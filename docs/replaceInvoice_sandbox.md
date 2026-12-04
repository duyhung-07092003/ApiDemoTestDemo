# replaceInvoice — phạm vi sandbox

Nguồn: nghiệp vụ người dùng cung cấp ngày 02/12/2026; đối chiếu `XMLValidate/C78/ReplaceVATInvoice.xsd`, `ValidateUtils.CheckValidateRelatedInvoice`, `ApplicableType` và `AdjustReplaceReasonCodeResolver` trong easyinvoice-admin.

- POST `/api/business/replaceInvoice`, mỗi request một hóa đơn. XML chỉ có gốc `ReplaceInv`.
- Form chọn loại dải, Pattern/ký hiệu và mẫu thuế trước khi mở phần nhập liệu, cùng luồng chọn với importInvoice. Pattern/ký hiệu đã chọn được dùng cho hóa đơn thay thế mới.
- JSON `Ikey` là hóa đơn gốc; XML `Ikey` là hóa đơn mới. Form thay thế chỉ nhập Ikey gốc, không hiển thị nhánh `RelatedInvoice`.
- Hai chế độ thuế dùng serializer/validator chung của hóa đơn. Không mang điều kiện kiểm chiết khấu/bảng kê của importInvoice sang luồng thay thế khi nghiệp vụ chưa xác nhận điều kiện đó.
- Danh mục nguồn `AdjustReplaceReasonCode` có mã 1–14 do người dùng cung cấp. Form chỉ cho chọn 4/5/6/7/8/11/13/14; các mã 1/2/3/9/10/12 chưa được tiếp nhận nên bị ẩn và bị trình kiểm tra từ chối. Bỏ mã hoặc dùng 0 vẫn cảnh báo vì phụ thuộc cấu hình mặc định trên server.
- `CreateDocument` bật mới gửi được `DeleteIkey`. Attachment chỉ nhận chuỗi người dùng nhập, không tự đoán định dạng tệp.
- InvNo phải nguyên dương, có cảnh báo InsertToStrip/412. Khi biết ngày/số gốc và có InvNo, kiểm số/ngày mới không nhỏ hơn số/ngày gốc. Không suy quy tắc này cho nhánh không có InvNo.
- Ngày gốc nội bộ `OrigDate` chỉ đối chiếu thuế 8%, không có trong body. Ngày gốc ngoài hệ thống thuộc `RelatedInvoice.ArisingDate`.
- Bộ kiểm tra XML hỗ trợ ReplaceInv và request HTTP/JSON của endpoint thay thế. Các điều kiện quyền, trạng thái gốc/CQT, HSM, ApprovalMode, cấu hình dải, lịch nghỉ/ngày ký và chứng thư vẫn do máy chủ xác minh.

## Gửi thật

Nút gửi thật gọi `/api/invoice-actions` sau khi các trường ở form hợp lệ. Route chỉ nhận hai nghiệp vụ ký số đã khai báo, kiểm lại request và tạo Authentication trên server từ env. Giao diện không hiển thị username/mật khẩu. Thao tác thay thế có hiệu lực thật khi người dùng bấm nút gửi.

## Kiểm thử

`node tests/replacement-invoice.cjs` kiểm root XML, khóa gốc/mới, RelatedInvoice, mã lý do, InvNo, conditional flags, hai mẫu thuế và ngày gốc cho thuế 8%. Các test cũ vẫn chạy cho importInvoice, VAT, dải và routes. Các test không ký số hay gọi API thay thế thật.

Tab Kiểm tra XML có ô OrigDate, placeholder ReplaceInv và nút lấy cả JSON request cùng cấu hình từ form. JSON được kiểm khóa gốc/mới, RelatedInvoice và kiểu tham số; ngày RelatedInvoice ưu tiên ngày đối chiếu nhập tay. Có InvNo mới đối chiếu thứ tự số/ngày với hóa đơn gốc. Thuế 8% kiểm theo ngày gốc, không theo ngày thay thế. DeleteIkey không có CreateDocument được nhắc là không có tác dụng. Với XML thuần, các tham số JSON chưa biết được ghi rõ trong cảnh báo phạm vi.

Đã kiểm trên trình duyệt các ca JSON hợp lệ, thiếu Ikey gốc, RelatedInvoice có số/ngày lớn hơn hóa đơn thay thế, ngày gốc ngoài snapshot VAT8, DeleteIkey bị bỏ qua và XML thuần. Test route mới dùng upstream giả lập; không phát hành hóa đơn thật trong kiểm thử.

Phản hồi mẫu là dữ liệu tĩnh có nhãn rõ ràng; không gán ý nghĩa số 0/1 cho KeyDocumentStatus khi tài liệu chưa xác nhận. HashAlgorithmType và kiểu Attachment chi tiết chưa rõ nên không tự đặt giá trị. Mục 30 không được cung cấp đầy đủ: XML đã đối chiếu XSD/source thay vì giả định từ tài liệu tham chiếu.
