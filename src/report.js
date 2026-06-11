/**
 * src/report.js — Logic tạo stale report từ Jira API và lưu vào KVS.
 *
 * Function này được dùng bởi HAI loại trigger trong manifest.yml:
 *
 *   1. scheduledTrigger (interval: day)
 *      - Forge tự gọi mỗi ngày; event có dạng: { scheduledTime: string }
 *      - Không cần trả về gì cả
 *
 *   2. webtrigger (key: test-report)
 *      - Developer gọi thủ công qua curl để test
 *      - event có dạng: { method, queryParameters, headers, body }
 *      - Phải trả về HTTP response object: { statusCode, headers, body }
 *
 * Cả hai loại trigger đều dùng chung hàm này. Ta phân biệt chúng bằng
 * cách kiểm tra xem event có thuộc tính `method` (HTTP method) không.
 */

import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';

// Key trong KVS — global page đọc từ đúng key này
const STORAGE_KEY = 'stale-report:latest';

/**
 * JQL query để tìm "stale" issues:
 *  - status = "In Progress": chỉ lấy issue đang trong trạng thái In Progress
 *  - updated <= "-5d": không được cập nhật trong 5 ngày trở lên
 *    (dấu trừ trong "-5d" = thời điểm 5 ngày trước, <= nghĩa là từ đó về trước)
 */
const JQL = 'status = "In Progress" AND updated <= "-5d"';

// Số issue tối đa lấy mỗi lần (Jira API giới hạn 100 mỗi request)
const MAX_RESULTS = 100;

/**
 * generateStaleReport — Handler chính cho cả scheduledTrigger và webtrigger.
 *
 * @param {object} event
 *   - scheduledTrigger: { scheduledTime: string }
 *   - webtrigger:       { method: string, queryParameters, headers, body }
 */
export async function generateStaleReport(event) {
  const triggerType = isWebTrigger(event) ? 'webtrigger' : 'scheduled';
  console.log(`[stale-report] Bắt đầu tạo report. Trigger: ${triggerType}`);

  try {
    // ── Bước 1: Gọi Jira Search API để tìm stale issues ──────────────────
    //
    // /rest/api/3/search đã bị xóa (410) — dùng endpoint mới /rest/api/3/search/jql
    // với POST body thay vì GET query params (theo migration guide của Atlassian).
    // .asApp() được dùng vì scheduledTrigger và webtrigger không có user context.
    // Yêu cầu scope: read:jira-work (đã khai báo trong manifest.yml)
    const response = await api.asApp().requestJira(
      route`/rest/api/3/search/jql`,
      {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jql: JQL,
          fields: ['summary', 'assignee', 'updated', 'status', 'priority'],
          maxResults: MAX_RESULTS,
        }),
      }
    );

    // Xử lý lỗi từ Jira API
    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[stale-report] Jira API lỗi ${response.status}: ${errorText}`);

      if (isWebTrigger(event)) {
        return buildHttpResponse(response.status, {
          error: `Jira API trả về lỗi: ${response.status}`,
          detail: errorText,
        });
      }
      return; // scheduledTrigger: chỉ cần log, Forge sẽ retry sau
    }

    const data = await response.json();

    // ── Bước 2: Chuyển đổi dữ liệu thô từ Jira sang dạng lean hơn ─────────
    //
    // Chỉ giữ các field cần thiết để giảm kích thước lưu trữ trong KVS.
    const report = {
      generatedAt: new Date().toISOString(),
      total: data.total,         // Tổng số issue khớp JQL (có thể > maxResults)
      returned: data.issues.length, // Số issue thực sự được trả về
      issues: data.issues.map(issue => ({
        key: issue.key,
        summary: issue.fields.summary,
        status: issue.fields.status?.name ?? 'Unknown',
        assignee: issue.fields.assignee?.displayName ?? 'Unassigned',
        updated: issue.fields.updated,
        priority: issue.fields.priority?.name ?? 'None',
      })),
    };

    // ── Bước 3: Lưu report snapshot vào KVS ───────────────────────────────
    //
    // kvs.set() ghi đè giá trị cũ nếu key đã tồn tại.
    // Global page resolver đọc từ cùng key STORAGE_KEY này.
    await kvs.set(STORAGE_KEY, report);
    console.log(`[stale-report] Đã lưu report. Stale issues: ${report.total} (trả về: ${report.returned})`);

    // ── Bước 4: Trả về HTTP response nếu gọi qua webtrigger ──────────────
    if (isWebTrigger(event)) {
      return buildHttpResponse(200, {
        message: 'Stale report đã được tạo thành công',
        total: report.total,
        returned: report.returned,
        generatedAt: report.generatedAt,
      });
    }

    // scheduledTrigger không cần return gì

  } catch (err) {
    console.error(`[stale-report] Lỗi không mong đợi: ${err.message}`, err);

    if (isWebTrigger(event)) {
      return buildHttpResponse(500, {
        error: 'Internal server error khi tạo report',
        message: err.message,
      });
    }
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Phân biệt webtrigger với scheduledTrigger bằng cách kiểm tra
 * thuộc tính `method` (HTTP method như "GET", "POST") trên event object.
 * ScheduledTrigger không có thuộc tính này.
 *
 * @param {object} event
 * @returns {boolean}
 */
function isWebTrigger(event) {
  return event != null && typeof event.method === 'string';
}

/**
 * Tạo HTTP response object theo đúng format Forge webtrigger yêu cầu.
 * Forge kiểm tra statusCode, headers (dạng string[]), và body (string).
 *
 * @param {number} statusCode
 * @param {object} bodyObject — sẽ được JSON.stringify
 * @returns {{ statusCode: number, headers: object, body: string }}
 */
function buildHttpResponse(statusCode, bodyObject) {
  return {
    statusCode,
    headers: { 'Content-Type': ['application/json'] },
    body: JSON.stringify(bodyObject),
  };
}
