# adjustInvoice — nghiệp vụ và luồng form

- POST `/api/business/adjustInvoice`, mỗi request một hóa đơn điều chỉnh và phát hành ngay bằng chữ ký server.
- Form điều chỉnh gửi JSON `Ikey` của hóa đơn gốc; nhánh `RelatedInvoice` không hiển thị trong form. Ikey của hóa đơn mới nằm trong `XmlData`; hai Ikey phải khác nhau.
- `XmlData` có một gốc `<AdjustInv>`. XSD TT78 bắt buộc `<Type>`: `2` tăng, `3` giảm, `4` điều chỉnh thông tin. Form xác định Type từ dấu của `Amount` phần chênh lệch; màn Kiểm tra XML đối chiếu lại.
- Form chọn loại dải, dải và mẫu thuế trước khi mở phần nhập liệu. `ArisingDate` và `Feature` được đánh dấu bắt buộc trong form điều chỉnh; cả nút gửi và màn Kiểm tra XML đều báo lỗi nếu bỏ trống.
- `AdjustReplaceReasonCode`, `ProcessInvNote` và `InvNo` nằm trong XML. `Pattern`, `Serial`, `Attachment`, `CreateDocument` nằm trong JSON khi có giá trị. Không gửi `OriginalIkey`, `AdjustReason` hoặc `DeleteIkey` từ form điều chỉnh.
- Form, request preview, bản xem hóa đơn và phản hồi dùng chung các component với replaceInvoice. Route `invoice-actions` xác thực dữ liệu, tạo Authentication trên server và chuyển request thật tới Softdreams khi người dùng bấm gửi.
- Các điều kiện HSM, quyền `Create_ajst`, ApprovalMode, trạng thái hóa đơn gốc/CQT, dải và chứng thư được máy chủ Softdreams kiểm tra khi gửi. Test trong repo dùng upstream giả lập, không phát hành hóa đơn thật.
