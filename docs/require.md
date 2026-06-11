Bài tập 6.3 — Scheduled Trigger: Weekly Stale Report
Mục tiêu: Thực hành scheduled trigger kết hợp Jira API và Storage.

Tạo scheduledTrigger 8h sáng hằng ngày (test bằng webtrigger)

Handler dùng JQL: "status = In Progress AND updated <= -5d" để tìm stale issues

Lưu kết quả report vào kvs với key "stale-report:latest"

Tạo jira:globalPage "Stale Report" để đọc và hiển thị report từ storage

Test workflow: gọi webtrigger URL -> kiểm tra storage -> xem globalPage

Gợi ý test với webtrigger:

Test Scheduled Trigger bằng Web Trigger

# manifest.yml: khai báo webtrigger trỏ cùng function

# modules:

#   webtrigger:

#     - key: test-report

#       function: generateStaleReport

#       response:

#         type: dynamic



# Terminal: lấy URL

$ forge webtrigger

# Chọn test-report -> nhận URL

$ curl -X GET "https://...webtrigger-url..."

# -> Function chạy ngay, không cần đợi interval