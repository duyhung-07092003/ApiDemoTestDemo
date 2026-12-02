# importAndIssueInvoice — phạm vi sandbox

Nguồn: tài liệu nghiệp vụ người dùng cung cấp ngày 02/12/2026. API chính: `POST /api/publish/importAndIssueInvoice`; tài liệu ghi `/api/publish/importAndPublishInvoice` là alias. Sandbox luôn dựng request theo đường dẫn chính. Không thêm API này vào route gửi thật của ứng dụng vì một lần gọi sẽ tạo, cấp số, ký và phát hành hóa đơn.

- XML dùng `<Invoices>` với một hoặc nhiều `<Inv><Invoice>`. Cùng bộ serializer và kiểm tra trường/thuế của `importInvoice`, hỗ trợ mẫu một thuế và nhiều thuế cho từng hóa đơn. `InvNo` chỉ thêm khi người dùng nhập và phải là số nguyên dương; cảnh báo nếu chưa xác minh `InsertToStrip` (máy chủ có thể trả 412).
- Body nhận `XmlData`, `Pattern`, `Serial`, `IkeyEmail`, `Convert` khi được chọn. `updateCus` mặc định true nên chỉ gửi `false` khi tắt. `TaxAuthorityCode` nằm trong XML và ô riêng chỉ hiện khi ký tự thứ 5 của Pattern là `M`.
- Kiểm tra XML nhận XML thuần, JSON hoặc request HTTP của cả endpoint chính và alias; kiểm `updateCus` là boolean, `InvNo` nguyên dương, cảnh báo trên 50 hóa đơn và lỗi trên 5000 hóa đơn. Các quy tắc chung của `importInvoice` vẫn áp dụng.
- Không khẳng định trạng thái Ikey, quyền `Release_invInList`, HSM, `ApprovalMode`, cấu hình ngày ký, dải chờ ký hoặc chứng thư. Phản hồi mẫu là tĩnh. Lệnh PowerShell/curl dùng chỗ giữ chỗ cho tài khoản/mật khẩu và chỉ được sao chép, không chạy trong ứng dụng.

Đã chạy `node tests/import-and-issue.cjs`, kiểm TypeScript, build production và kiểm tra trên trình duyệt form phát hành, `updateCus`, `InvNo`, chuyển request sang Kiểm tra XML. Không có request tới API ký số trong kiểm thử trình duyệt.

Tài liệu `replaceInvoice` mới đã được đối chiếu với implementation hiện có: root `<ReplaceInv>`, Ikey gốc/mới, RelatedInvoice, mã lý do, OrigDate cho thuế 8%, InvNo/InsertToStrip, CreateDocument/DeleteIkey, Attachment và luồng Kiểm tra XML. `replaceInvoice` tiếp tục chỉ dựng request, không gửi thật.
