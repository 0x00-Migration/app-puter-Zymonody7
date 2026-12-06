/*
 * Copyright (C) 2024-present Puter Technologies Inc.
 * Compatibility shim for better-sqlite3 on Bun's native bun:sqlite.
 */

import { Database as BunDatabase } from 'bun:sqlite';

export interface RunResult {
    changes: number;
    lastInsertRowid: number | bigint;
}

export interface StatementCompat {
    all(...params: unknown[]): unknown[];
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): RunResult;
}

export class DatabaseCompat {
    readonly #db: BunDatabase;

    constructor(filename: string) {
        this.#db = new BunDatabase(filename, { create: true });
        if (filename !== ':memory:') {
            try {
                this.#db.exec('PRAGMA journal_mode = WAL;');
                this.#db.exec('PRAGMA synchronous = NORMAL;');
                this.#db.exec('PRAGMA busy_timeout = 5000;');
            } catch {
                // Best effort pragma setup
            }
        }
    }

    prepare(sql: string): StatementCompat {
        const stmt = this.#db.query(sql);
        return {
            all(...params: unknown[]) {
                return stmt.all(...(params as never[]));
            },
            get(...params: unknown[]) {
                const row = stmt.get(...(params as never[]));
                return row === null ? undefined : row;
            },
            run(...params: unknown[]): RunResult {
                const info = stmt.run(...(params as never[]));
                return {
                    changes: Number(info?.changes ?? 0),
                    lastInsertRowid: info?.lastInsertRowid ?? 0,
                };
            },
        };
    }

    exec(sql: string): this {
        const stripped = sql
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/--[^\n]*/g, '')
            .replace(/;/g, '')
            .trim();
        if (!stripped) {
            return this;
        }
        this.#db.exec(sql);
        return this;
    }

    pragma(pragmaStr: string, options?: { simple?: boolean }): unknown {
        const stmt = this.#db.query(`PRAGMA ${pragmaStr}`);
        if (options?.simple) {
            const row = stmt.get() as Record<string, unknown> | null;
            if (!row) return undefined;
            const keys = Object.keys(row);
            return keys.length > 0 ? row[keys[0]] : undefined;
        }
        return stmt.all();
    }

    transaction<F extends (...args: never[]) => unknown>(fn: F): F {
        return this.#db.transaction(fn) as unknown as F;
    }

    close(): void {
        this.#db.close(false);
    }
}

export default DatabaseCompat;
