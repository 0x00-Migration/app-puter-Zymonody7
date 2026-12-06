/*
 * Copyright (C) 2024-present Puter Technologies Inc.
 * In-process SQLite-backed DynamoDB engine for Dopame OS.
 */

import { Database as BunDatabase } from 'bun:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface DdbCondition {
    expression: string;
    names?: Record<string, string>;
    values?: Record<string, unknown>;
}

function makeCondFailedError(oldItem?: Record<string, unknown>): Error & {
    name: string;
    Item?: Record<string, unknown>;
} {
    const err = new Error('The conditional request failed') as Error & {
        name: string;
        Item?: Record<string, unknown>;
    };
    err.name = 'ConditionalCheckFailedException';
    if (oldItem !== undefined) {
        err.Item = oldItem;
    }
    return err;
}

function deepClone<T>(v: T): T {
    if (v === undefined || v === null) return v;
    return JSON.parse(JSON.stringify(v)) as T;
}

function ddbTypeOf(val: unknown): string {
    if (val === null) return 'NULL';
    if (typeof val === 'string') return 'S';
    if (typeof val === 'number') return 'N';
    if (typeof val === 'boolean') return 'BOOL';
    if (Array.isArray(val)) return 'L';
    if (val instanceof Uint8Array || Buffer.isBuffer(val)) return 'B';
    if (typeof val === 'object') return 'M';
    return 'NULL';
}

function splitTopLevel(expr: string, sepChar = ','): string[] {
    const out: string[] = [];
    let depth = 0;
    let current = '';
    for (let i = 0; i < expr.length; i++) {
        const ch = expr[i];
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
        if (ch === sepChar && depth === 0) {
            if (current.trim()) out.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    if (current.trim()) out.push(current.trim());
    return out;
}

function resolveAttrName(
    token: string,
    names: Record<string, string>,
): string {
    const t = token.trim();
    if (t.startsWith('#')) {
        return names[t] ?? t.slice(1);
    }
    return t;
}

function parseAttrPath(
    pathExpr: string,
    names: Record<string, string>,
): Array<string | number> {
    const segments: Array<string | number> = [];
    for (const part of pathExpr.trim().split('.')) {
        const bracketMatch = /^([^[]+)(\[.+\])$/.exec(part.trim());
        if (!bracketMatch) {
            segments.push(resolveAttrName(part, names));
        } else {
            segments.push(resolveAttrName(bracketMatch[1], names));
            const idxMatches = bracketMatch[2].matchAll(/\[(\d+)\]/g);
            for (const m of idxMatches) {
                segments.push(Number(m[1]));
            }
        }
    }
    return segments;
}

function getByPath(
    item: Record<string, unknown> | undefined,
    pathExpr: string,
    names: Record<string, string>,
): unknown {
    if (!item) return undefined;
    const segments = parseAttrPath(pathExpr, names);
    let cur: unknown = item;
    for (const seg of segments) {
        if (cur === null || cur === undefined || typeof cur !== 'object') {
            return undefined;
        }
        cur = (cur as Record<string | number, unknown>)[seg];
    }
    return cur;
}

function setByPath(
    item: Record<string, unknown>,
    pathExpr: string,
    names: Record<string, string>,
    value: unknown,
): void {
    const segments = parseAttrPath(pathExpr, names);
    if (segments.length === 0) return;
    let cur: Record<string | number, unknown> = item;
    for (let i = 0; i < segments.length - 1; i++) {
        const seg = segments[i];
        const nextSeg = segments[i + 1];
        if (
            cur[seg] === undefined ||
            cur[seg] === null ||
            typeof cur[seg] !== 'object'
        ) {
            cur[seg] = typeof nextSeg === 'number' ? [] : {};
        }
        cur = cur[seg] as Record<string | number, unknown>;
    }
    const last = segments[segments.length - 1];
    if (value === undefined) {
        if (Array.isArray(cur) && typeof last === 'number') {
            cur.splice(last, 1);
        } else {
            delete cur[last];
        }
    } else {
        cur[last] = value;
    }
}

function removeByPath(
    item: Record<string, unknown>,
    pathExpr: string,
    names: Record<string, string>,
): void {
    const segments = parseAttrPath(pathExpr, names);
    if (segments.length === 0) return;
    let cur: unknown = item;
    for (let i = 0; i < segments.length - 1; i++) {
        if (cur === null || cur === undefined || typeof cur !== 'object') {
            return;
        }
        cur = (cur as Record<string | number, unknown>)[segments[i]];
    }
    if (cur === null || cur === undefined || typeof cur !== 'object') return;
    const last = segments[segments.length - 1];
    if (Array.isArray(cur) && typeof last === 'number') {
        if (last >= 0 && last < cur.length) cur.splice(last, 1);
    } else {
        delete (cur as Record<string | number, unknown>)[last];
    }
}

function evalCondition(
    expr: string,
    item: Record<string, unknown> | undefined,
    names: Record<string, string>,
    values: Record<string, unknown>,
): boolean {
    const trimmed = expr.trim();
    if (!trimmed) return true;

    // Strip matching outer parentheses
    if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
        let depth = 0;
        let wrapsAll = true;
        for (let i = 0; i < trimmed.length; i++) {
            if (trimmed[i] === '(') depth++;
            else if (trimmed[i] === ')') depth--;
            if (depth === 0 && i < trimmed.length - 1) {
                wrapsAll = false;
                break;
            }
        }
        if (wrapsAll) {
            return evalCondition(trimmed.slice(1, -1), item, names, values);
        }
    }

    // Split top-level OR
    const orParts = splitKeywordTopLevel(trimmed, 'OR');
    if (orParts.length > 1) {
        return orParts.some((p) => evalCondition(p, item, names, values));
    }

    // Split top-level AND
    const andParts = splitKeywordTopLevel(trimmed, 'AND');
    if (andParts.length > 1) {
        return andParts.every((p) => evalCondition(p, item, names, values));
    }

    // Leading NOT
    const notMatch = /^NOT\s+(.+)$/i.exec(trimmed);
    if (notMatch) {
        return !evalCondition(notMatch[1], item, names, values);
    }

    // Functions: attribute_not_exists, attribute_exists, attribute_type, begins_with, contains
    const fnMatch = /^([a-zA-Z_]+)\((.+)\)$/.exec(trimmed);
    if (fnMatch) {
        const fnName = fnMatch[1].toLowerCase();
        const args = splitTopLevel(fnMatch[2], ',');
        if (fnName === 'attribute_not_exists') {
            return getByPath(item, args[0], names) === undefined;
        }
        if (fnName === 'attribute_exists') {
            return getByPath(item, args[0], names) !== undefined;
        }
        if (fnName === 'attribute_type') {
            const val = getByPath(item, args[0], names);
            const expectedType = resolveOperand(args[1], item, names, values);
            return val !== undefined && ddbTypeOf(val) === expectedType;
        }
        if (fnName === 'begins_with') {
            const val = resolveOperand(args[0], item, names, values);
            const prefix = resolveOperand(args[1], item, names, values);
            return (
                typeof val === 'string' &&
                typeof prefix === 'string' &&
                val.startsWith(prefix)
            );
        }
        if (fnName === 'contains') {
            const val = resolveOperand(args[0], item, names, values);
            const sub = resolveOperand(args[1], item, names, values);
            if (typeof val === 'string' && typeof sub === 'string') {
                return val.includes(sub);
            }
            if (Array.isArray(val)) {
                return val.includes(sub);
            }
            return false;
        }
    }

    // Comparisons: <=, >=, <>, =, <, >
    const cmpMatch = /^(.+?)\s*(<=|>=|<>|=|<|>)\s*(.+)$/.exec(trimmed);
    if (cmpMatch) {
        const lhs = resolveOperand(cmpMatch[1], item, names, values);
        const op = cmpMatch[2];
        const rhs = resolveOperand(cmpMatch[3], item, names, values);
        switch (op) {
            case '=':
                return lhs === rhs;
            case '<>':
                return lhs !== rhs;
            case '<':
                return (
                    lhs !== undefined &&
                    rhs !== undefined &&
                    (lhs as number) < (rhs as number)
                );
            case '<=':
                return (
                    lhs !== undefined &&
                    rhs !== undefined &&
                    (lhs as number) <= (rhs as number)
                );
            case '>':
                return (
                    lhs !== undefined &&
                    rhs !== undefined &&
                    (lhs as number) > (rhs as number)
                );
            case '>=':
                return (
                    lhs !== undefined &&
                    rhs !== undefined &&
                    (lhs as number) >= (rhs as number)
                );
        }
    }

    throw new Error(`Unsupported DynamoDB condition expression: ${trimmed}`);
}

function splitKeywordTopLevel(expr: string, keyword: 'AND' | 'OR'): string[] {
    const parts: string[] = [];
    let depth = 0;
    let last = 0;
    const upper = expr.toUpperCase();
    const re = new RegExp(`\\b${keyword}\\b`, 'g');
    let i = 0;
    while (i < expr.length) {
        const ch = expr[i];
        if (ch === '(') depth++;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        if (depth === 0) {
            re.lastIndex = i;
            const m = re.exec(upper);
            if (m && m.index === i) {
                parts.push(expr.slice(last, i).trim());
                i += keyword.length;
                last = i;
                continue;
            }
        }
        i++;
    }
    const tail = expr.slice(last).trim();
    if (tail || parts.length > 0) parts.push(tail);
    return parts.filter(Boolean);
}

function resolveOperand(
    token: string,
    item: Record<string, unknown> | undefined,
    names: Record<string, string>,
    values: Record<string, unknown>,
): unknown {
    const t = token.trim();
    if (t.startsWith(':')) {
        return deepClone(values[t]);
    }
    const sizeMatch = /^size\((.+)\)$/i.exec(t);
    if (sizeMatch) {
        const v = resolveOperand(sizeMatch[1], item, names, values);
        if (typeof v === 'string' || Array.isArray(v)) return v.length;
        if (v && typeof v === 'object') return Object.keys(v).length;
        return 0;
    }
    const ifNotExistsMatch = /^if_not_exists\((.+)\)$/i.exec(t);
    if (ifNotExistsMatch) {
        const args = splitTopLevel(ifNotExistsMatch[1], ',');
        const existing = getByPath(item, args[0], names);
        if (existing !== undefined) return deepClone(existing);
        return resolveOperand(args[1], item, names, values);
    }
    const listAppendMatch = /^list_append\((.+)\)$/i.exec(t);
    if (listAppendMatch) {
        const args = splitTopLevel(listAppendMatch[1], ',');
        const left = resolveOperand(args[0], item, names, values);
        const right = resolveOperand(args[1], item, names, values);
        const lArr = Array.isArray(left) ? deepClone(left) : [];
        const rArr = Array.isArray(right) ? deepClone(right) : [];
        return [...lArr, ...rArr];
    }
    return deepClone(getByPath(item, t, names));
}

function evalValueExpr(
    expr: string,
    item: Record<string, unknown>,
    names: Record<string, string>,
    values: Record<string, unknown>,
): unknown {
    const t = expr.trim();
    // Check top-level + or -
    let depth = 0;
    for (let i = t.length - 1; i >= 0; i--) {
        const ch = t[i];
        if (ch === ')' || ch === ']') depth++;
        else if (ch === '(' || ch === '[') depth = Math.max(0, depth - 1);
        else if (depth === 0 && (ch === '+' || ch === '-')) {
            const leftStr = t.slice(0, i).trim();
            const rightStr = t.slice(i + 1).trim();
            if (leftStr && rightStr) {
                const l = Number(evalValueExpr(leftStr, item, names, values));
                const r = Number(evalValueExpr(rightStr, item, names, values));
                return ch === '+' ? l + r : l - r;
            }
        }
    }
    return resolveOperand(t, item, names, values);
}

function applyUpdateExpression(
    item: Record<string, unknown>,
    expr: string,
    names: Record<string, string>,
    values: Record<string, unknown>,
): void {
    // Parse SET / REMOVE / ADD / DELETE clauses
    const clauseRe = /\b(SET|REMOVE|ADD|DELETE)\b/gi;
    const matches: Array<{ op: string; start: number; end: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = clauseRe.exec(expr)) !== null) {
        matches.push({
            op: m[1].toUpperCase(),
            start: m.index,
            end: m.index + m[0].length,
        });
    }
    for (let i = 0; i < matches.length; i++) {
        const cur = matches[i];
        const nextStart = i + 1 < matches.length ? matches[i + 1].start : expr.length;
        const body = expr.slice(cur.end, nextStart).trim();
        if (!body) continue;
        const parts = splitTopLevel(body, ',');
        if (cur.op === 'SET') {
            for (const part of parts) {
                const eqIdx = part.indexOf('=');
                if (eqIdx === -1) continue;
                const lhs = part.slice(0, eqIdx).trim();
                const rhs = part.slice(eqIdx + 1).trim();
                const val = evalValueExpr(rhs, item, names, values);
                setByPath(item, lhs, names, val);
            }
        } else if (cur.op === 'REMOVE') {
            for (const part of parts) {
                removeByPath(item, part.trim(), names);
            }
        } else if (cur.op === 'ADD') {
            for (const part of parts) {
                const spaceIdx = part.search(/\s+/);
                if (spaceIdx === -1) continue;
                const lhs = part.slice(0, spaceIdx).trim();
                const rhs = part.slice(spaceIdx).trim();
                const delta = resolveOperand(rhs, item, names, values);
                const existing = getByPath(item, lhs, names);
                if (typeof delta === 'number') {
                    setByPath(
                        item,
                        lhs,
                        names,
                        (typeof existing === 'number' ? existing : 0) + delta,
                    );
                }
            }
        }
    }
}

export class LocalSqliteDDBEngine {
    readonly #db: BunDatabase;
    readonly #keySchemas = new Map<string, string[]>();

    constructor(dbPath: string) {
        const isMemory = !dbPath || dbPath.startsWith(':memory:');
        const target = isMemory ? ':memory:' : dbPath;
        if (!isMemory) {
            const dir = dirname(target);
            if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
        }
        this.#db = new BunDatabase(target, { create: true });
        if (!isMemory) {
            try {
                this.#db.exec('PRAGMA journal_mode = WAL;');
                this.#db.exec('PRAGMA synchronous = NORMAL;');
                this.#db.exec('PRAGMA busy_timeout = 5000;');
            } catch {
                // ignore
            }
        }
        this.#db.exec(`
            CREATE TABLE IF NOT EXISTS ddb_tables (
                table_name TEXT PRIMARY KEY,
                key_schema_json TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS ddb_items (
                table_name TEXT NOT NULL,
                pk TEXT NOT NULL,
                sk TEXT NOT NULL,
                item_json TEXT NOT NULL,
                PRIMARY KEY (table_name, pk, sk)
            );
            CREATE INDEX IF NOT EXISTS idx_ddb_table_pk_sk
                ON ddb_items (table_name, pk, sk);
        `);
    }

    registerKeySchema(table: string, keyNames: string[]): void {
        this.#keySchemas.set(table, keyNames);
    }

    #getKeyNames(table: string, fallbackObj?: Record<string, unknown>): string[] {
        const known = this.#keySchemas.get(table);
        if (known && known.length > 0) return known;
        const row = this.#db
            .query('SELECT key_schema_json FROM ddb_tables WHERE table_name = ?')
            .get(table) as { key_schema_json: string } | null;
        if (row) {
            const parsed = JSON.parse(row.key_schema_json) as string[];
            this.#keySchemas.set(table, parsed);
            return parsed;
        }
        if (fallbackObj) {
            return Object.keys(fallbackObj);
        }
        return ['namespace', 'key'];
    }

    #extractPkSk(
        table: string,
        keyObj: Record<string, unknown>,
    ): { pk: string; sk: string; keyNames: string[] } {
        const keyNames = this.#getKeyNames(table, keyObj);
        const pkName = keyNames[0] ?? 'namespace';
        const skName = keyNames[1];
        const pk = String(keyObj[pkName] ?? '');
        const sk = skName ? String(keyObj[skName] ?? '') : '';
        return { pk, sk, keyNames };
    }

    createTableIfNotExists(
        table: string,
        keyNames: string[],
    ): { alreadyExisted: boolean } {
        this.registerKeySchema(table, keyNames);
        const existing = this.#db
            .query('SELECT 1 FROM ddb_tables WHERE table_name = ?')
            .get(table);
        if (existing) return { alreadyExisted: true };
        this.#db
            .query(
                'INSERT OR IGNORE INTO ddb_tables (table_name, key_schema_json) VALUES (?, ?)',
            )
            .run(table, JSON.stringify(keyNames));
        return { alreadyExisted: false };
    }

    get(table: string, key: Record<string, unknown>): { Item?: Record<string, unknown> } {
        const { pk, sk } = this.#extractPkSk(table, key);
        const row = this.#db
            .query(
                'SELECT item_json FROM ddb_items WHERE table_name = ? AND pk = ? AND sk = ?',
            )
            .get(table, pk, sk) as { item_json: string } | null;
        if (!row) return {};
        return { Item: JSON.parse(row.item_json) as Record<string, unknown> };
    }

    put(
        table: string,
        item: Record<string, unknown>,
        opts?: { condition?: DdbCondition; returnOldOnRefusal?: boolean },
    ): Record<string, unknown> {
        const { pk, sk } = this.#extractPkSk(table, item);
        const runTx = this.#db.transaction(() => {
            const existingRow = this.#db
                .query(
                    'SELECT item_json FROM ddb_items WHERE table_name = ? AND pk = ? AND sk = ?',
                )
                .get(table, pk, sk) as { item_json: string } | null;
            const existingItem = existingRow
                ? (JSON.parse(existingRow.item_json) as Record<string, unknown>)
                : undefined;

            if (opts?.condition) {
                const ok = evalCondition(
                    opts.condition.expression,
                    existingItem,
                    opts.condition.names ?? {},
                    opts.condition.values ?? {},
                );
                if (!ok) {
                    throw makeCondFailedError(
                        opts.returnOldOnRefusal ? existingItem : undefined,
                    );
                }
            }

            const stored = deepClone(item);
            this.#db
                .query(
                    'INSERT OR REPLACE INTO ddb_items (table_name, pk, sk, item_json) VALUES (?, ?, ?, ?)',
                )
                .run(table, pk, sk, JSON.stringify(stored));
            return {};
        });
        return runTx();
    }

    del(
        table: string,
        key: Record<string, unknown>,
        opts?: {
            returnOld?: boolean;
            condition?: DdbCondition;
            returnOldOnRefusal?: boolean;
        },
    ): { Attributes?: Record<string, unknown> } {
        const { pk, sk } = this.#extractPkSk(table, key);
        const runTx = this.#db.transaction(() => {
            const existingRow = this.#db
                .query(
                    'SELECT item_json FROM ddb_items WHERE table_name = ? AND pk = ? AND sk = ?',
                )
                .get(table, pk, sk) as { item_json: string } | null;
            const existingItem = existingRow
                ? (JSON.parse(existingRow.item_json) as Record<string, unknown>)
                : undefined;

            if (opts?.condition) {
                const ok = evalCondition(
                    opts.condition.expression,
                    existingItem,
                    opts.condition.names ?? {},
                    opts.condition.values ?? {},
                );
                if (!ok) {
                    throw makeCondFailedError(
                        opts.returnOldOnRefusal ? existingItem : undefined,
                    );
                }
            }

            this.#db
                .query(
                    'DELETE FROM ddb_items WHERE table_name = ? AND pk = ? AND sk = ?',
                )
                .run(table, pk, sk);
            if (opts?.returnOld && existingItem) {
                return { Attributes: existingItem };
            }
            return {};
        });
        return runTx();
    }

    update(
        table: string,
        key: Record<string, unknown>,
        expression: string,
        expressionValues?: Record<string, unknown>,
        expressionNames?: Record<string, string>,
        options?: { condition?: string },
    ): { Attributes?: Record<string, unknown> } {
        const { pk, sk } = this.#extractPkSk(table, key);
        const names = expressionNames ?? {};
        const values = expressionValues ?? {};

        const runTx = this.#db.transaction(() => {
            const existingRow = this.#db
                .query(
                    'SELECT item_json FROM ddb_items WHERE table_name = ? AND pk = ? AND sk = ?',
                )
                .get(table, pk, sk) as { item_json: string } | null;
            const existingItem = existingRow
                ? (JSON.parse(existingRow.item_json) as Record<string, unknown>)
                : undefined;

            if (options?.condition) {
                const ok = evalCondition(options.condition, existingItem, names, values);
                if (!ok) {
                    throw makeCondFailedError();
                }
            }

            const nextItem: Record<string, unknown> = existingItem
                ? deepClone(existingItem)
                : deepClone(key);
            applyUpdateExpression(nextItem, expression, names, values);

            this.#db
                .query(
                    'INSERT OR REPLACE INTO ddb_items (table_name, pk, sk, item_json) VALUES (?, ?, ?, ?)',
                )
                .run(table, pk, sk, JSON.stringify(nextItem));
            return { Attributes: nextItem };
        });
        return runTx();
    }

    query(
        table: string,
        keys: Record<string, unknown>,
        limit = 0,
        pageKey?: Record<string, unknown>,
        options?: {
            scanIndexForward?: boolean;
            beginsWith?: { key: string; value: string };
            select?: 'COUNT';
            projection?: string[];
            filter?: DdbCondition;
        },
    ): {
        Items?: Record<string, unknown>[];
        Count?: number;
        LastEvaluatedKey?: Record<string, unknown>;
    } {
        const keyNames = this.#getKeyNames(table, keys);
        const pkName = keyNames[0] ?? 'namespace';
        const skName = keyNames[1];
        const pkVal = String(keys[pkName] ?? '');
        const forward = options?.scanIndexForward !== false;
        const order = forward ? 'ASC' : 'DESC';

        const rows = this.#db
            .query(
                `SELECT sk, item_json FROM ddb_items WHERE table_name = ? AND pk = ? ORDER BY sk ${order}`,
            )
            .all(table, pkVal) as Array<{ sk: string; item_json: string }>;

        const startSk =
            pageKey && skName && pageKey[skName] !== undefined
                ? String(pageKey[skName])
                : undefined;
        const beginsPrefix = options?.beginsWith?.value;

        let filtered = rows
            .filter((r) => {
                if (beginsPrefix && !r.sk.startsWith(beginsPrefix)) return false;
                if (startSk !== undefined) {
                    if (forward ? r.sk <= startSk : r.sk >= startSk) return false;
                }
                return true;
            })
            .map((r) => JSON.parse(r.item_json) as Record<string, unknown>);

        // Note: in DynamoDB, Limit applies BEFORE FilterExpression!
        let lastEvaluatedKey: Record<string, unknown> | undefined;
        if (limit > 0 && filtered.length > limit) {
            const pageSlice = filtered.slice(0, limit);
            const lastItem = pageSlice[pageSlice.length - 1];
            if (lastItem) {
                lastEvaluatedKey = Object.fromEntries(
                    keyNames.map((k) => [k, lastItem[k]]),
                );
            }
            filtered = pageSlice;
        }

        if (options?.filter) {
            const fNames = options.filter.names ?? {};
            const fValues = options.filter.values ?? {};
            filtered = filtered.filter((it) =>
                evalCondition(options.filter!.expression, it, fNames, fValues),
            );
        }

        if (options?.select === 'COUNT') {
            return {
                Count: filtered.length,
                ...(lastEvaluatedKey ? { LastEvaluatedKey: lastEvaluatedKey } : {}),
            };
        }

        if (options?.projection && options.projection.length > 0) {
            const proj = options.projection;
            filtered = filtered.map((it) => {
                const out: Record<string, unknown> = {};
                for (const attr of proj) {
                    if (attr in it) out[attr] = it[attr];
                }
                return out;
            });
        }

        return {
            Items: filtered,
            Count: filtered.length,
            ...(lastEvaluatedKey ? { LastEvaluatedKey: lastEvaluatedKey } : {}),
        };
    }

    batchGet(
        params: { table: string; items: Record<string, unknown> }[],
    ): { Responses: Record<string, Record<string, unknown>[]>; ConsumedCapacity: never[] } {
        const responses: Record<string, Record<string, unknown>[]> = {};
        for (const { table, items } of params) {
            const res = this.get(table, items);
            if (res.Item) {
                (responses[table] ??= []).push(res.Item);
            }
        }
        return { Responses: responses, ConsumedCapacity: [] };
    }

    batchPut(params: { table: string; item: Record<string, unknown> }[]): {
        ConsumedCapacity: never[];
    } {
        const runTx = this.#db.transaction(() => {
            for (const { table, item } of params) {
                this.put(table, item);
            }
        });
        runTx();
        return { ConsumedCapacity: [] };
    }

    batchDel(params: { table: string; key: Record<string, unknown> }[]): {
        ConsumedCapacity: never[];
    } {
        const runTx = this.#db.transaction(() => {
            for (const { table, key } of params) {
                this.del(table, key);
            }
        });
        runTx();
        return { ConsumedCapacity: [] };
    }

    sweepExpired(table: string, ttlAttribute: string): void {
        const now = Date.now() / 1000;
        const rows = this.#db
            .query('SELECT pk, sk, item_json FROM ddb_items WHERE table_name = ?')
            .all(table) as Array<{ pk: string; sk: string; item_json: string }>;
        const delStmt = this.#db.query(
            'DELETE FROM ddb_items WHERE table_name = ? AND pk = ? AND sk = ?',
        );
        const runTx = this.#db.transaction(() => {
            for (const row of rows) {
                const item = JSON.parse(row.item_json) as Record<string, unknown>;
                const ttl = item[ttlAttribute];
                if (typeof ttl === 'number' && ttl !== 0 && ttl < now) {
                    delStmt.run(table, row.pk, row.sk);
                }
            }
        });
        runTx();
    }

    close(): void {
        this.#db.close(false);
    }
}
