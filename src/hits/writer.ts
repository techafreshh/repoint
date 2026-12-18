import type { Db } from '../db/client.js';
import type { DeviceClass } from './device.js';

export interface HitRecord {
  linkId: number;
  targetId: number;
  ts: string;
  method: string;
  path: string;
  status: number;
  userAgent: string | null;
  referer: string | null;
  deviceClass: DeviceClass;
  botName: string | null;
  visitorHash: string;
  isDuplicate: 0 | 1;
}

export type HitWriter = (hit: HitRecord) => void;

/**
 * The only module that writes the raw hit log. The row is append-only; later
 * bot and dedupe rules set their columns when the row is inserted, never by
 * updating it afterwards.
 */
export function createHitWriter(db: Db): HitWriter {
  const insert = db.prepare(
    `INSERT INTO hits
       (link_id, target_id, ts, method, path, status, user_agent, referer,
        device_class, bot_name, visitor_hash, is_duplicate)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  return (hit) => {
    insert.run(
      hit.linkId,
      hit.targetId,
      hit.ts,
      hit.method,
      hit.path,
      hit.status,
      hit.userAgent,
      hit.referer,
      hit.deviceClass,
      hit.botName,
      hit.visitorHash,
      hit.isDuplicate,
    );
  };
}
