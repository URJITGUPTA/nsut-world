import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { SEED_NOTICES, type Notice } from '@nsut/shared';

/** Campus notice board, shared by all instances and persisted to disk. */
export class NoticeStore {
  private list: Notice[] = [];
  constructor(private file: string) {
    try {
      if (existsSync(file)) this.list = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      console.warn('[notices] could not read store, starting fresh', e);
    }
    if (!this.list.length) {
      this.list = SEED_NOTICES.map((text, i) => ({ id: `seed${i}`, text, author: 'NSUT Admin', at: Date.now() - i * 3_600_000 }));
    }
  }
  all() {
    return this.list.slice(0, 30);
  }
  add(text: string, author: string) {
    const n: Notice = { id: Math.random().toString(36).slice(2, 10), text, author, at: Date.now() };
    this.list.unshift(n);
    this.list = this.list.slice(0, 60);
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify(this.list, null, 2));
    } catch (e) {
      console.warn('[notices] persist failed', e);
    }
    return n;
  }
}
