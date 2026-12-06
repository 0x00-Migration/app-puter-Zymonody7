/*
 * Copyright (C) 2024-present Puter Technologies Inc.
 * In-process local-disk S3 client & same-origin presigner for Dopame OS.
 */

import {
    AbortMultipartUploadCommand,
    CompleteMultipartUploadCommand,
    CopyObjectCommand,
    CreateMultipartUploadCommand,
    DeleteObjectCommand,
    DeleteObjectsCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    type S3Client as AwsS3Client,
    UploadPartCommand,
    UploadPartCopyCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'node:crypto';
import {
    createReadStream,
    existsSync,
    mkdirSync,
    readFileSync,
    rmSync,
    statSync,
    unlinkSync,
    writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';

interface ObjectMetadata {
    contentType: string;
    etag: string;
    contentLength: number;
    lastModified: string;
}

function makeMissingKeyError(key: string): Error & {
    name: string;
    Code: string;
    $metadata: { httpStatusCode: number };
} {
    const err = new Error(`NoSuchKey: ${key}`) as Error & {
        name: string;
        Code: string;
        $metadata: { httpStatusCode: number };
    };
    err.name = 'NoSuchKey';
    err.Code = 'NoSuchKey';
    err.$metadata = { httpStatusCode: 404 };
    return err;
}

function safeSegment(name: string): string {
    return encodeURIComponent(name).replace(/\./g, '%2E');
}

function encodeObjectPath(baseDir: string, bucket: string, key: string): string {
    const bucketDir = safeSegment(bucket || 'puter-local');
    const keyParts = key
        .split('/')
        .filter((p) => p.length > 0 && p !== '.' && p !== '..')
        .map(safeSegment);
    if (keyParts.length === 0) {
        keyParts.push('_empty');
    }
    const target = resolve(baseDir, bucketDir, ...keyParts);
    const root = resolve(baseDir);
    if (!target.startsWith(`${root}/`) && target !== root) {
        throw new Error(`Invalid object path: ${bucket}/${key}`);
    }
    return target;
}

async function bodyToBuffer(body: unknown): Promise<Buffer> {
    if (body === undefined || body === null) return Buffer.alloc(0);
    if (Buffer.isBuffer(body)) return body;
    if (body instanceof Uint8Array) {
        return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
    }
    if (typeof body === 'string') return Buffer.from(body, 'utf8');
    if (body instanceof Readable) {
        const chunks: Buffer[] = [];
        for await (const chunk of body) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        return Buffer.concat(chunks);
    }
    if (typeof (body as ReadableStream<Uint8Array>).getReader === 'function') {
        const reader = (body as ReadableStream<Uint8Array>).getReader();
        const chunks: Buffer[] = [];
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) chunks.push(Buffer.from(value));
        }
        return Buffer.concat(chunks);
    }
    if (typeof (body as Blob).arrayBuffer === 'function') {
        return Buffer.from(await (body as Blob).arrayBuffer());
    }
    return Buffer.from(String(body));
}

function parseRange(
    rangeHeader: string,
    totalSize: number,
): { start: number; end: number } | null {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!match) return null;
    const [, startStr, endStr] = match;
    if (totalSize === 0) return null;
    let start: number;
    let end: number;
    if (startStr === '' && endStr !== '') {
        const suffix = Number(endStr);
        start = Math.max(0, totalSize - suffix);
        end = totalSize - 1;
    } else if (startStr !== '' && endStr === '') {
        start = Number(startStr);
        end = totalSize - 1;
    } else if (startStr !== '' && endStr !== '') {
        start = Number(startStr);
        end = Math.min(totalSize - 1, Number(endStr));
    } else {
        return null;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
        return null;
    }
    return { start, end };
}

function parseCopySource(copySource: string): { bucket: string; key: string } {
    const cleaned = copySource.replace(/^\/+/, '');
    const slashIdx = cleaned.indexOf('/');
    if (slashIdx === -1) {
        throw new Error(`Invalid CopySource: ${copySource}`);
    }
    const bucket = decodeURIComponent(cleaned.slice(0, slashIdx));
    const key = decodeURIComponent(cleaned.slice(slashIdx + 1));
    return { bucket, key };
}

export class LocalDiskS3Client {
    readonly baseDir: string;
    readonly signingSecret: string;
    readonly publicBaseUrl: () => string;

    constructor(opts: {
        baseDir: string;
        signingSecret: string;
        publicBaseUrl: () => string;
    }) {
        this.baseDir = resolve(opts.baseDir);
        this.signingSecret = opts.signingSecret;
        this.publicBaseUrl = opts.publicBaseUrl;
        mkdirSync(this.baseDir, { recursive: true });
    }

    destroy(): void {
        // Nothing to tear down
    }

    #objectPaths(bucket: string, key: string): { dataPath: string; metaPath: string } {
        const dataPath = encodeObjectPath(this.baseDir, bucket, key);
        return { dataPath, metaPath: `${dataPath}.__meta.json` };
    }

    #multipartDir(uploadId: string): string {
        return resolve(this.baseDir, '_multipart', safeSegment(uploadId));
    }

    #readMeta(metaPath: string, dataPath: string): ObjectMetadata {
        if (existsSync(metaPath)) {
            try {
                return JSON.parse(readFileSync(metaPath, 'utf8')) as ObjectMetadata;
            } catch {
                // fall through
            }
        }
        const st = statSync(dataPath);
        return {
            contentType: 'application/octet-stream',
            etag: `"${crypto.createHash('md5').update(`${st.size}-${st.mtimeMs}`).digest('hex')}"`,
            contentLength: st.size,
            lastModified: st.mtime.toISOString(),
        };
    }

    signParams(params: Record<string, string>): string {
        const sorted = Object.keys(params)
            .sort()
            .map((k) => `${k}=${params[k]}`)
            .join('&');
        return crypto
            .createHmac('sha256', this.signingSecret)
            .update(sorted)
            .digest('hex');
    }

    verifySignedParams(params: Record<string, string>, sig: string): boolean {
        const exp = Number(params.exp ?? '0');
        if (!Number.isFinite(exp) || Date.now() / 1000 > exp) return false;
        const expected = this.signParams(params);
        if (sig.length !== expected.length) return false;
        return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    }

    signUrl(command: unknown, expiresInSeconds = 3600): string {
        const base = this.publicBaseUrl().replace(/\/+$/, '');
        const exp = String(Math.floor(Date.now() / 1000) + Math.max(1, Math.floor(expiresInSeconds)));
        const input = (command as { input?: Record<string, unknown> })?.input ?? {};
        const bucket = String(input.Bucket ?? 'puter-local');
        const key = String(input.Key ?? '');

        const signable: Record<string, string> = {
            bucket,
            key,
            exp,
        };

        if (command instanceof PutObjectCommand) {
            signable.op = 'put';
            if (input.ContentType !== undefined) signable.ct = String(input.ContentType);
            if (input.ContentLength !== undefined) signable.cl = String(input.ContentLength);
        } else if (command instanceof UploadPartCommand) {
            signable.op = 'part';
            signable.uid = String(input.UploadId ?? '');
            signable.pn = String(input.PartNumber ?? '');
            if (input.ContentLength !== undefined) signable.cl = String(input.ContentLength);
        } else {
            signable.op = 'get';
            if (input.ResponseContentType !== undefined) {
                signable.rct = String(input.ResponseContentType);
            }
        }

        const sig = this.signParams(signable);
        const query = new URLSearchParams({ ...signable, sig });
        const encodedKey = key
            .split('/')
            .map((s) => encodeURIComponent(s))
            .join('/');
        return `${base}/_acde_s3/${encodeURIComponent(bucket)}/${encodedKey}?${query.toString()}`;
    }

    async send(command: unknown): Promise<Record<string, unknown>> {
        if (command instanceof PutObjectCommand) {
            const { Bucket = 'puter-local', Key = '', Body, ContentType } = command.input;
            const buf = await bodyToBuffer(Body);
            const { dataPath, metaPath } = this.#objectPaths(Bucket, Key);
            mkdirSync(dirname(dataPath), { recursive: true });
            writeFileSync(dataPath, buf);
            const etag = `"${crypto.createHash('md5').update(buf).digest('hex')}"`;
            const meta: ObjectMetadata = {
                contentType: ContentType || 'application/octet-stream',
                etag,
                contentLength: buf.byteLength,
                lastModified: new Date().toISOString(),
            };
            writeFileSync(metaPath, JSON.stringify(meta));
            return { ETag: etag };
        }

        if (command instanceof HeadObjectCommand) {
            const { Bucket = 'puter-local', Key = '' } = command.input;
            const { dataPath, metaPath } = this.#objectPaths(Bucket, Key);
            if (!existsSync(dataPath)) {
                throw makeMissingKeyError(Key);
            }
            const meta = this.#readMeta(metaPath, dataPath);
            return {
                ContentLength: meta.contentLength,
                ContentType: meta.contentType,
                ETag: meta.etag,
                LastModified: new Date(meta.lastModified),
            };
        }

        if (command instanceof GetObjectCommand) {
            const { Bucket = 'puter-local', Key = '', Range } = command.input;
            const { dataPath, metaPath } = this.#objectPaths(Bucket, Key);
            if (!existsSync(dataPath)) {
                throw makeMissingKeyError(Key);
            }
            const meta = this.#readMeta(metaPath, dataPath);
            const totalSize = statSync(dataPath).size;
            if (Range) {
                const parsed = parseRange(Range, totalSize);
                if (parsed) {
                    const stream = createReadStream(dataPath, {
                        start: parsed.start,
                        end: parsed.end,
                    });
                    return {
                        Body: stream,
                        ContentLength: parsed.end - parsed.start + 1,
                        ContentType: meta.contentType,
                        ContentRange: `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
                        ETag: meta.etag,
                        LastModified: new Date(meta.lastModified),
                    };
                }
            }
            return {
                Body: createReadStream(dataPath),
                ContentLength: totalSize,
                ContentType: meta.contentType,
                ETag: meta.etag,
                LastModified: new Date(meta.lastModified),
            };
        }

        if (command instanceof DeleteObjectCommand) {
            const { Bucket = 'puter-local', Key = '' } = command.input;
            const { dataPath, metaPath } = this.#objectPaths(Bucket, Key);
            try {
                if (existsSync(dataPath)) unlinkSync(dataPath);
            } catch {
                // ignore
            }
            try {
                if (existsSync(metaPath)) unlinkSync(metaPath);
            } catch {
                // ignore
            }
            return {};
        }

        if (command instanceof DeleteObjectsCommand) {
            const { Bucket = 'puter-local', Delete } = command.input;
            for (const obj of Delete?.Objects ?? []) {
                if (!obj.Key) continue;
                await this.send(new DeleteObjectCommand({ Bucket, Key: obj.Key }));
            }
            return { Deleted: Delete?.Objects ?? [] };
        }

        if (command instanceof CopyObjectCommand) {
            const {
                Bucket = 'puter-local',
                Key = '',
                CopySource = '',
                ContentType,
            } = command.input;
            const src = parseCopySource(CopySource);
            const srcPaths = this.#objectPaths(src.bucket, src.key);
            if (!existsSync(srcPaths.dataPath)) {
                throw makeMissingKeyError(src.key);
            }
            const buf = readFileSync(srcPaths.dataPath);
            const srcMeta = this.#readMeta(srcPaths.metaPath, srcPaths.dataPath);
            const dstPaths = this.#objectPaths(Bucket, Key);
            mkdirSync(dirname(dstPaths.dataPath), { recursive: true });
            writeFileSync(dstPaths.dataPath, buf);
            const meta: ObjectMetadata = {
                contentType: ContentType || srcMeta.contentType,
                etag: srcMeta.etag,
                contentLength: buf.byteLength,
                lastModified: new Date().toISOString(),
            };
            writeFileSync(dstPaths.metaPath, JSON.stringify(meta));
            return { CopyObjectResult: { ETag: meta.etag } };
        }

        if (command instanceof CreateMultipartUploadCommand) {
            const { Bucket = 'puter-local', Key = '', ContentType } = command.input;
            const uploadId = crypto.randomUUID();
            const dir = this.#multipartDir(uploadId);
            mkdirSync(dir, { recursive: true });
            writeFileSync(
                join(dir, 'meta.json'),
                JSON.stringify({
                    bucket: Bucket,
                    key: Key,
                    contentType: ContentType || 'application/octet-stream',
                }),
            );
            return { UploadId: uploadId };
        }

        if (command instanceof UploadPartCommand) {
            const { UploadId = '', PartNumber = 1, Body } = command.input;
            const dir = this.#multipartDir(UploadId);
            if (!existsSync(dir)) {
                throw new Error(`NoSuchUpload: ${UploadId}`);
            }
            const buf = await bodyToBuffer(Body);
            writeFileSync(join(dir, `part-${PartNumber}`), buf);
            const etag = `"${crypto.createHash('md5').update(buf).digest('hex')}"`;
            return { ETag: etag };
        }

        if (command instanceof UploadPartCopyCommand) {
            const {
                UploadId = '',
                PartNumber = 1,
                CopySource = '',
                CopySourceRange,
            } = command.input;
            const dir = this.#multipartDir(UploadId);
            if (!existsSync(dir)) {
                throw new Error(`NoSuchUpload: ${UploadId}`);
            }
            const src = parseCopySource(CopySource);
            const srcPaths = this.#objectPaths(src.bucket, src.key);
            if (!existsSync(srcPaths.dataPath)) {
                throw makeMissingKeyError(src.key);
            }
            const fullBuf = readFileSync(srcPaths.dataPath);
            let slice = fullBuf;
            if (CopySourceRange) {
                const parsed = parseRange(CopySourceRange, fullBuf.byteLength);
                if (parsed) {
                    slice = fullBuf.subarray(parsed.start, parsed.end + 1);
                }
            }
            writeFileSync(join(dir, `part-${PartNumber}`), slice);
            const etag = `"${crypto.createHash('md5').update(slice).digest('hex')}"`;
            return { CopyPartResult: { ETag: etag } };
        }

        if (command instanceof CompleteMultipartUploadCommand) {
            const {
                Bucket = 'puter-local',
                Key = '',
                UploadId = '',
                MultipartUpload,
            } = command.input;
            const dir = this.#multipartDir(UploadId);
            if (!existsSync(dir)) {
                throw new Error(`NoSuchUpload: ${UploadId}`);
            }
            let contentType = 'application/octet-stream';
            const metaFile = join(dir, 'meta.json');
            if (existsSync(metaFile)) {
                const parsed = JSON.parse(readFileSync(metaFile, 'utf8')) as {
                    contentType?: string;
                };
                if (parsed.contentType) contentType = parsed.contentType;
            }
            const parts = [...(MultipartUpload?.Parts ?? [])].sort(
                (a, b) => (a.PartNumber ?? 0) - (b.PartNumber ?? 0),
            );
            const buffers = parts.map((p) =>
                readFileSync(join(dir, `part-${p.PartNumber}`)),
            );
            const merged = Buffer.concat(buffers);
            const { dataPath, metaPath } = this.#objectPaths(Bucket, Key);
            mkdirSync(dirname(dataPath), { recursive: true });
            writeFileSync(dataPath, merged);
            const etag = `"${crypto.createHash('md5').update(merged).digest('hex')}"`;
            writeFileSync(
                metaPath,
                JSON.stringify({
                    contentType,
                    etag,
                    contentLength: merged.byteLength,
                    lastModified: new Date().toISOString(),
                } satisfies ObjectMetadata),
            );
            rmSync(dir, { recursive: true, force: true });
            return { ETag: etag };
        }

        if (command instanceof AbortMultipartUploadCommand) {
            const { UploadId = '' } = command.input;
            rmSync(this.#multipartDir(UploadId), { recursive: true, force: true });
            return {};
        }

        throw new Error(`Unsupported S3 command: ${String(command)}`);
    }
}

export async function signS3CommandUrl(
    client: AwsS3Client | LocalDiskS3Client,
    command: Parameters<typeof getSignedUrl>[1],
    options: { expiresIn: number },
): Promise<string> {
    if (client instanceof LocalDiskS3Client || typeof (client as LocalDiskS3Client).signUrl === 'function') {
        return (client as LocalDiskS3Client).signUrl(command, options.expiresIn);
    }
    return getSignedUrl(client as AwsS3Client, command, options);
}
