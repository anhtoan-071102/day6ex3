/**
 * src/resolvers/index.js — Backend resolvers cho Stale Report global page.
 *
 * Resolver là cầu nối giữa frontend UI Kit và backend Forge storage.
 * Frontend gọi invoke('getStaleReport') qua @forge/bridge,
 * Forge định tuyến đến resolver.define('getStaleReport', ...) ở đây.
 *
 * Tại sao cần resolver thay vì gọi KVS thẳng từ frontend?
 *   KVS (@forge/kvs) chỉ có thể gọi từ backend (resolver, trigger function).
 *   Frontend không có quyền truy cập trực tiếp storage API.
 */

import Resolver from '@forge/resolver';
import { kvs } from '@forge/kvs';

// Phải khớp với STORAGE_KEY trong src/report.js
const STORAGE_KEY = 'stale-report:latest';

const resolver = new Resolver();

/**
 * getStaleReport — Đọc report snapshot mới nhất từ KVS.
 *
 * Trả về null nếu chưa có report nào được tạo (KVS key chưa tồn tại).
 * Frontend sẽ hiển thị EmptyState khi nhận null.
 */
resolver.define('getStaleReport', async () => {
  const report = await kvs.get(STORAGE_KEY);
  // kvs.get() trả về undefined nếu key không tồn tại; đổi thành null để frontend xử lý dễ hơn
  return report ?? null;
});

// Export handler để src/index.js re-export ra ngoài
export const handler = resolver.getDefinitions();
