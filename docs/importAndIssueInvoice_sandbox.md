# importAndIssueInvoice — phạm vi sandbox

Nguồn: tài liệu nghiệp vụ người dùng cung cấp ngày 02/12/2026. API chính: `POST /api/publish/importAndIssueInvoice`; tài liệu ghi `/api/publish/importAndPublishInvoice` là alias. Form dùng endpoint chính và bước chọn dải/mẫu thuế như `importInvoice`.

- XML dùng `<Invoices>` với một hoặc nhiều `<Inv><Invoice>`. Cùng bộ serializer và kiểm tra trường/thuế của `importInvoice`, hỗ trợ mẫu một thuế và nhiều thuế cho từng hóa đơn. `InvNo` chỉ thêm khi người dùng nhập và phải là số nguyên dương; cảnh báo nếu chưa xác minh `InsertToStrip` (máy chủ có thể trả 412).
- Body nhận `XmlData`, `Pattern`, `Serial`, `IkeyEmail`, `Convert` khi được chọn. `updateCus` mặc định true nên chỉ gửi `false` khi tắt. `TaxAuthorityCode` nằm trong XML và ô riêng chỉ hiện khi ký tự thứ 5 của Pattern là `M`.
- Kiểm tra XML nhận XML thuần, JSON hoặc request HTTP của cả endpoint chính và alias; kiểm `updateCus` là boolean, `InvNo` nguyên dương, cảnh báo trên 50 hóa đơn và lỗi trên 5000 hóa đơn. Các quy tắc chung của `importInvoice` vẫn áp dụng.
- Nút gửi thật gọi `/api/invoice-actions`. Route giới hạn `import-and-issue` và `replace-invoice`, kiểm lại dữ liệu, tự tạo Authentication từ env ở server rồi chuyển request tới domain cấu hình. Response thật được hiện ngay dưới nút gửi. Không khẳng định trước trạng thái Ikey, quyền `Release_invInList`, HSM, `ApprovalMode`, cấu hình ngày ký, dải chờ ký hoặc chứng thư. Phản hồi mẫu trong tab riêng là dữ liệu tĩnh.

Kiểm thử route dùng upstream giả lập, không gọi API ký số thật. Gửi thật chỉ xảy ra khi người dùng bấm nút gửi trên giao diện.

Tài liệu `replaceInvoice` mới đã được đối chiếu với implementation hiện có: root `<ReplaceInv>`, Ikey gốc/mới, RelatedInvoice, mã lý do, OrigDate cho thuế 8%, InvNo/InsertToStrip, CreateDocument/DeleteIkey, Attachment và luồng Kiểm tra XML. API này dùng cùng route gửi thật khi người dùng bấm nút gửi.
