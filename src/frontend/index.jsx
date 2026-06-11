/**
 * src/frontend/index.jsx — Stale Report Global Page UI
 *
 * Component này được render bởi Forge UI Kit 2 (@forge/react).
 *
 * QUAN TRỌNG — Quy tắc UI Kit:
 *  - Tất cả component visual PHẢI import từ '@forge/react'
 *  - Hook useState/useEffect import từ 'react' — OK
 *  - KHÔNG dùng <div>, <span>, <p>, v.v. — sẽ không render
 *  - Không có component tên "Table" — dùng DynamicTable
 *
 * Luồng hoạt động:
 *  1. Component mount → gọi invoke('getStaleReport') → backend resolver đọc KVS
 *  2. Nhận data (hoặc null) → render bảng hoặc empty state
 */

import React, { useState, useEffect } from 'react';
import ForgeReconciler, {
  Text,
  Heading,
  Stack,
  Inline,
  Lozenge,
  Badge,
  Spinner,
  SectionMessage,
  DynamicTable,
  EmptyState,
} from '@forge/react';
import { invoke } from '@forge/bridge';

// Ánh xạ Jira priority name sang Lozenge appearance
// Appearance hợp lệ: default | inprogress | moved | new | removed | success | warning
const PRIORITY_APPEARANCE = {
  Highest: 'removed',
  High:    'warning',
  Medium:  'inprogress',
  Low:     'success',
  Lowest:  'default',
  None:    'default',
};

// Định nghĩa cột cho DynamicTable
// `key` phải unique, `content` là label hiển thị trên header
const TABLE_HEAD = {
  cells: [
    { key: 'issueKey', content: 'Key',          isSortable: true  },
    { key: 'summary',  content: 'Summary',       isSortable: false },
    { key: 'assignee', content: 'Assignee',      isSortable: true  },
    { key: 'priority', content: 'Priority',      isSortable: true  },
    { key: 'updated',  content: 'Last Updated',  isSortable: true  },
  ],
};

/**
 * Chuyển ISO date string thành dạng dễ đọc theo locale của browser.
 * Trả về '—' nếu input không hợp lệ.
 */
function formatDate(isoString) {
  if (!isoString) return '—';
  try {
    return new Date(isoString).toLocaleString();
  } catch {
    return isoString;
  }
}

// ─── Main Component ──────────────────────────────────────────────────────────

function StaleReportPage() {
  // report: object từ KVS, hoặc null nếu chưa có report
  const [report,  setReport]  = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);

  useEffect(() => {
    // Gọi resolver 'getStaleReport' được định nghĩa trong src/resolvers/index.js
    // invoke() trả về Promise; Forge bridge tự xử lý serialization
    invoke('getStaleReport')
      .then(data => {
        setReport(data);   // data = report object hoặc null
        setLoading(false);
      })
      .catch(err => {
        console.error('Lỗi khi load stale report:', err);
        setError('Không thể load report. Kiểm tra app logs để biết thêm chi tiết.');
        setLoading(false);
      });
  }, []); // [] = chỉ chạy khi component mount lần đầu

  // ── Loading state ──
  if (loading) {
    return (
      <Stack alignInline="center" space="space.200">
        <Spinner size="large" />
        <Text>Đang tải stale report...</Text>
      </Stack>
    );
  }

  // ── Error state ──
  if (error) {
    return (
      <SectionMessage appearance="error" title="Lỗi tải report">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  // ── Empty state: report chưa được tạo lần nào ──
  if (!report) {
    return (
      <EmptyState
        header="Chưa có report nào được tạo"
        description="Report chạy tự động mỗi ngày. Dùng lệnh 'forge webtrigger' để lấy URL test và tạo report ngay lập tức."
      />
    );
  }

  // ── Chuyển issues thành format DynamicTable yêu cầu ──
  // Mỗi row cần: key (unique string) và cells (array of { key, content })
  const tableRows = report.issues.map(issue => ({
    key: issue.key,
    cells: [
      {
        key:     'issueKey',
        content: <Text>{issue.key}</Text>,
      },
      {
        key:     'summary',
        content: <Text>{issue.summary}</Text>,
      },
      {
        key:     'assignee',
        content: <Text>{issue.assignee}</Text>,
      },
      {
        key: 'priority',
        content: (
          <Lozenge appearance={PRIORITY_APPEARANCE[issue.priority] ?? 'default'}>
            {issue.priority}
          </Lozenge>
        ),
      },
      {
        key:     'updated',
        content: <Text>{formatDate(issue.updated)}</Text>,
      },
    ],
  }));

  // ── Main report view ──
  return (
    <Stack space="space.300">

      {/* Header */}
      <Heading as="h1">Stale Issues Report</Heading>

      {/* Metadata bar: tổng số issue + thời gian tạo report */}
      <Inline space="space.200" alignBlock="center">
        <Text>Stale issues tìm thấy:</Text>
        <Badge appearance="important">{report.total}</Badge>
        <Text>  |  Report được tạo lúc:</Text>
        <Text>{formatDate(report.generatedAt)}</Text>
      </Inline>

      {/* Giải thích "stale" nghĩa là gì */}
      <SectionMessage
        appearance="information"
        title='Thế nào là "stale issue"?'
      >
        <Text>
          Issues có status "In Progress" nhưng không được cập nhật trong 5 ngày trở lên.
          JQL: status = "In Progress" AND updated &lt;= "-5d"
        </Text>
      </SectionMessage>

      {/* Bảng dữ liệu hoặc empty state nếu không có issue nào */}
      {report.issues.length === 0 ? (
        <EmptyState
          header="Không có stale issues"
          description='Tất cả issues "In Progress" đều đã được cập nhật gần đây.'
        />
      ) : (
        <DynamicTable
          head={TABLE_HEAD}
          rows={tableRows}
          defaultSortKey="updated"
          defaultSortOrder="ASC"
          rowsPerPage={20}
          isFixedSize
        />
      )}

    </Stack>
  );
}

// ForgeReconciler.render() là điểm khởi động của mọi Forge UI Kit app.
// Tương đương ReactDOM.render() trong React thông thường.
ForgeReconciler.render(<StaleReportPage />);
