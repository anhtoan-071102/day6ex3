Bài tập 6.2 — Event Trigger với Filter phức tạp
Mục tiêu: Thực hành filter.expression với nhiều điều kiện.

Tạo trigger cho avi:jira:updated:issue

Filter expression: chỉ chạy khi issue type là Bug VÀ priority thay đổi sang Highest

Gợi ý expression: event.issue.fields.issuetype.name == "Bug" && event.issue.fields.priority.name == "Highest"

Handler: thêm comment cảnh báo và assign issue cho project lead

Dùng onError: RECEIVE_AND_LOG để debug nếu expression lỗi