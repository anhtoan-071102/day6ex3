# Bài 6.2 — Event Trigger với Filter phức tạp: Hướng dẫn học

## Mục tiêu

Khi một Jira issue kiểu **Bug** được cập nhật priority sang **Highest**, app Forge tự động:
1. Assign issue cho **Project Lead**
2. Thêm **comment cảnh báo ADF** lên issue

---

## 1. Kiến trúc tổng thể

```
Jira Cloud
    │
    │  bất kỳ issue nào được update
    ▼
Atlassian Event Bus  ──► avi:jira:updated:issue
    │
    │  filter.expression (server-side):
    │    issuetype == "Bug" AND priority == "Highest"
    ▼
Forge Trigger Runtime  ──► gọi run()
    │
    ├── GET /rest/api/3/project/{key}    (lấy project lead)
    ├── PUT /rest/api/3/issue/{key}/assignee  (assign cho lead)
    └── POST /rest/api/3/issue/{key}/comment  (thêm warning comment)
```

---

## 2. Điểm khác biệt so với bài 6.1

| | Bài 6.1 (auto-comment) | Bài 6.2 (auto-warning-bug) |
|---|---|---|
| **Event** | `avi:jira:created:issue` | `avi:jira:updated:issue` |
| **Filter** | project key == 'FOR' | issuetype == Bug AND priority == Highest |
| **Handler** | Thêm comment chào mừng | Assign lead + thêm warning comment |
| **API calls** | 1 (POST comment) | 3 (GET project, PUT assignee, POST comment) |
| **Tại sao ignoreSelf quan trọng hơn** | App không tạo event tương tự | App PUT assignee → tạo ra `updated:issue` → **vòng lặp nếu không có ignoreSelf** |

---

## 3. Filter Expression phức tạp

### Cú pháp

```yaml
filter:
  ignoreSelf: true
  expression: >
    event.issue.fields.issuetype.name == "Bug" &&
    event.issue.fields.priority.name == "Highest"
  onError: RECEIVE_AND_LOG
```

`>` trong YAML là **block scalar** — cho phép viết expression trên nhiều dòng mà không cần escape.

### Tại sao `ignoreSelf: true` CỰC KỲ quan trọng ở đây

Bài này handler thực hiện `PUT /assignee` — đây là thao tác **update issue**. Forge sẽ
phát sinh event `avi:jira:updated:issue` từ chính hành động đó.

```
Issue update (priority → Highest)
    → Trigger fires → PUT assignee
        → avi:jira:updated:issue phát ra
            → Trigger fires lại (nếu không có ignoreSelf)
                → PUT assignee lại
                    → ... vòng lặp vô hạn
```

`ignoreSelf: true` cắt đứt vòng lặp này ngay tại nguồn.

### Expression kiểm tra trạng thái, không kiểm tra changelog

Expression `event.issue.fields.priority.name == "Highest"` hỏi: **"Issue hiện tại có
priority Highest không?"** — không phải **"Priority có VỪA thay đổi sang Highest không?"**.

**Hệ quả thực tế:** Nếu ai đó update summary của một Bug đang có priority Highest, trigger
vẫn kích hoạt. Để chính xác hơn, kiểm tra changelog trong handler:

```javascript
// Kiểm tra changelog xem có thay đổi priority không
const priorityChanged = event.changelog?.items?.some(
  item => item.field === 'priority' && item.toString === 'Highest'
);
if (!priorityChanged) return; // Bỏ qua nếu priority không đổi
```

Bài này không implement bước này để giữ đơn giản, nhưng đây là best practice trong production.

---

## 4. Luồng lấy Project Lead

```javascript
// 1. GET project info
const projectResponse = await api
  .asApp()
  .requestJira(route`/rest/api/3/project/${projectKey}`, {
    headers: { 'Accept': 'application/json' },
  });

const projectData = await projectResponse.json();

// 2. Lấy accountId của lead
const leadAccountId = projectData.lead?.accountId ?? null;
```

`project.lead` có thể null nếu project chưa được đặt lead. Luôn dùng optional chaining `?.`.

---

## 5. Assign Issue cho Project Lead

```javascript
// PUT /rest/api/3/issue/{key}/assignee
// Body chỉ cần { accountId: "..." }
// Response: 204 No Content (không có body)
await api.asApp().requestJira(
  route`/rest/api/3/issue/${issueKey}/assignee`,
  {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accountId: leadAccountId }),
  }
);
```

**Lưu ý:** Không nên throw lỗi ở bước assign để bước thêm comment vẫn chạy được,
dù assign thất bại. Luôn xử lý partial failure trong trigger handler.

---

## 6. Scopes cần thiết

```yaml
scopes:
  - read:jira-work   # GET /rest/api/3/project — đọc thông tin project (lead)
  - write:jira-work  # PUT /assignee + POST /comment — update issue và thêm comment
```

Không cần thêm scope so với bài 6.1. `write:jira-work` bao gồm cả assign và comment.

---

## 7. onError: RECEIVE_AND_LOG

```yaml
filter:
  onError: RECEIVE_AND_LOG
```

| Giá trị | Hành vi khi expression lỗi |
|---------|---------------------------|
| `IGNORE` | Bỏ qua event, không log |
| `IGNORE_AND_LOG` | Bỏ qua event, ghi log |
| `RECEIVE` | Vẫn gọi function, không log |
| `RECEIVE_AND_LOG` | Vẫn gọi function, ghi log (**khuyến nghị khi debug**) |

Dùng `RECEIVE_AND_LOG` trong development để phát hiện lỗi expression sớm.
Có thể đổi sang `IGNORE` trong production khi đã ổn định.

---

## 8. Defense-in-depth: Validate lại trong handler

```javascript
// Dù filter.expression đã lọc server-side, kiểm tra lại trong code.
// Lý do: khi onError: RECEIVE_AND_LOG, function vẫn được gọi dù expression lỗi.
if (issueType !== 'Bug' || priority !== 'Highest') {
  console.log(`[auto-warning] Skipping ${issueKey}: not a Bug with Highest priority`);
  return;
}
```

Đây là pattern "defense-in-depth": không phụ thuộc hoàn toàn vào một lớp filter duy nhất.

---

## 9. Hướng dẫn test

### Bước 1 — Chạy tunnel (tránh delay 3 phút)

```bash
forge tunnel
```

### Bước 2 — Tạo hoặc mở issue Bug trong project FOR

Đảm bảo issue có type = **Bug** (không phải Task, Story, ...).

### Bước 3 — Đổi priority sang Highest

Trong issue detail → trường Priority → chọn **Highest** → Save.

### Bước 4 — Kiểm tra kết quả

Trong vài giây:
- Tab **Comments**: comment cảnh báo 🚨 xuất hiện
- Trường **Assignee**: đổi thành Project Lead của project FOR

### Bước 5 — Xem logs

```bash
forge logs -e development --since 15m
```

Tìm dòng:
```
[auto-warning] Assigned FOR-XX to project lead <tên>
[auto-warning] Warning comment added to FOR-XX. Comment ID: ...
```

---

## 10. Cấu trúc file

```
ex61-auto-comment/          (branch: ex62-auto-warning-bug)
├── manifest.yml            # trigger: avi:jira:updated:issue + filter phức tạp
├── src/
│   └── index.js            # run(): GET project → PUT assignee → POST comment
└── docs/
    ├── require1.md         # Yêu cầu bài 6.2
    └── guide.md            # Tài liệu này
```
