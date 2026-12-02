# replaceInvoice — phạm vi sandbox

Nguồn: nghiệp vụ người dùng cung cấp ngày 02/12/2026; đối chiếu `XMLValidate/C78/ReplaceVATInvoice.xsd`, `ValidateUtils.CheckValidateRelatedInvoice`, `ApplicableType` và `AdjustReplaceReasonCodeResolver` trong easyinvoice-admin.

- POST `/api/business/replaceInvoice`, mỗi request một hóa đơn. XML chỉ có gốc `ReplaceInv`.
- JSON `Ikey` là hóa đơn gốc; XML `Ikey` là hóa đơn mới. Gốc ngoài hệ thống dùng `RelatedInvoice` thay cho JSON Ikey.
- Hai chế độ thuế dùng serializer/validator chung của hóa đơn. Không mang điều kiện kiểm chiết khấu/bảng kê của importInvoice sang luồng thay thế khi nghiệp vụ chưa xác nhận điều kiện đó.
- Mã lý do 4/13/14 đã được xác nhận; 1/2/3/9/10/12 không được nhận. Bỏ mã hoặc 0 theo nhánh chuyển đổi/default của nguồn; sandbox cảnh báo thay vì tự chọn cấu hình công ty.
- `CreateDocument` bật mới gửi được `DeleteIkey`. Attachment chỉ nhận chuỗi người dùng nhập, không tự đoán định dạng tệp.
- InvNo phải nguyên dương, có cảnh báo InsertToStrip/412. Khi biết ngày/số gốc và có InvNo, kiểm số/ngày mới không nhỏ hơn số/ngày gốc. Không suy quy tắc này cho nhánh không có InvNo.
- Ngày gốc nội bộ `OrigDate` chỉ đối chiếu thuế 8%, không có trong body. Ngày gốc ngoài hệ thống thuộc `RelatedInvoice.ArisingDate`.
- Bộ kiểm tra XML hỗ trợ ReplaceInv và request HTTP/JSON của endpoint thay thế. Các điều kiện quyền, trạng thái gốc/CQT, HSM, ApprovalMode, cấu hình dải, lịch nghỉ/ngày ký và chứng thư vẫn do máy chủ xác minh.

## Gửi thật

Nút gửi 7802 bị khóa theo yêu cầu nghiệp vụ. Luồng gửi chung cũng bỏ qua `replace-invoice`. Không bổ sung route proxy phát hành. Lệnh PowerShell/curl chỉ được dựng để người dùng sao chép; không chạy trong kiểm thử. Username, mật khẩu và taxCode là placeholder, không đọc/hiển thị credential từ env.

## Kiểm thử

`node tests/replacement-invoice.cjs` kiểm root XML, khóa gốc/mới, RelatedInvoice, mã lý do, InvNo, conditional flags, hai mẫu thuế và ngày gốc cho thuế 8%. Các test cũ vẫn chạy cho importInvoice, VAT, dải và routes. Các test không ký số hay gọi API thay thế thật.

Tab Kiểm tra XML có ô OrigDate, placeholder ReplaceInv và nút lấy cả JSON request cùng cấu hình từ form. JSON được kiểm khóa gốc/mới, RelatedInvoice và kiểu tham số; ngày RelatedInvoice ưu tiên ngày đối chiếu nhập tay. Có InvNo mới đối chiếu thứ tự số/ngày với hóa đơn gốc. Thuế 8% kiểm theo ngày gốc, không theo ngày thay thế. DeleteIkey không có CreateDocument được nhắc là không có tác dụng. Với XML thuần, các tham số JSON chưa biết được ghi rõ trong cảnh báo phạm vi.

Đã kiểm trên trình duyệt các ca JSON hợp lệ, thiếu Ikey gốc, RelatedInvoice có số/ngày lớn hơn hóa đơn thay thế, ngày gốc ngoài snapshot VAT8, DeleteIkey bị bỏ qua và XML thuần. Không có request tới endpoint ký số trong các phép thử.

Phản hồi mẫu là dữ liệu tĩnh có nhãn rõ ràng; không gán ý nghĩa số 0/1 cho KeyDocumentStatus khi tài liệu chưa xác nhận. HashAlgorithmType và kiểu Attachment chi tiết chưa rõ nên không tự đặt giá trị. Mục 30 không được cung cấp đầy đủ: XML đã đối chiếu XSD/source thay vì giả định từ tài liệu tham chiếu.
