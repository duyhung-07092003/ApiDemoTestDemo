# Cấu trúc thêm API hóa đơn

## Luồng hiện tại

1. `lib/softdreams/endpoints.ts` là nơi duy nhất khai báo method và path của API Softdreams. Domain và tài khoản chỉ đọc trên server từ `config.server.ts` và `auth.server.ts`.
2. `lib/softdreams/invoice.ts`, `html-invoice.ts` và `validate.ts` giữ dữ liệu hóa đơn, chuyển thành XML và kiểm tra các trường dùng chung. `htmlInvoiceIssues()` ghép kiểm tra hóa đơn và kiểm tra mẫu nhập HTML.
3. Mỗi nghiệp vụ giữ hàm riêng trong `import-and-issue.ts`, `replacement-invoice.ts` hoặc `adjustment-invoice.ts`: dựng body, kiểm tra điều kiện riêng và cảnh báo. `buildCorrectiveXml()` chia sẻ phần XML hóa đơn cho thay thế và điều chỉnh; mỗi API vẫn giữ root và quy tắc Type riêng. Các hàm này không gọi mạng, nên dùng được cho form, server và test.
4. `app/api/invoice-actions/route.ts` nhận action, kiểm tra dữ liệu đầu vào bằng hàm `prepare...`, chọn hàm qua `actionPreparers`, tạo Authentication trên server và gửi request thật. Response thật được chuyển về form; request xem trước không thực hiện phát hành.
5. `InvoiceApiRequestPanel` dựng request đầy đủ, tab XmlData, bản xem trước, phản hồi mẫu và sao chép. `request-xml-preview.tsx` xử lý tô thẻ XML và định vị ô nhập. Mỗi form chỉ cung cấp dữ liệu và hàm chọn ô của mình.

## Thêm API phát hành mới

1. Thêm khóa, method và path vào `SOFTDREAMS_APIS`. Dùng `softdreamsApiUrl()` hoặc `formatSoftdreamsRequest()`; không khai báo lại URL trong component nghiệp vụ.
2. Tạo file nghiệp vụ trong `lib/softdreams/` với các hàm thuần: `build...Body(input)`, `...Issues(input)` và `...Warnings(input)`. Dùng `buildHtmlInvoiceBatch()` và `htmlInvoiceIssues()` nếu API nhận cùng cấu trúc hóa đơn TT78. Nếu XML có root/quy tắc khác, dựng phần khác đó trong file nghiệp vụ.
3. Thêm `prepare...()` trong route `invoice-actions` để xác thực shape đầu vào và gọi các hàm nghiệp vụ. Đăng ký hàm trong `actionPreparers`. Route tiếp tục dùng Authentication, giới hạn body, timeout, kiểm tra Origin và xử lý response chung.
4. Tạo form hoặc dùng `ImportInvoiceForm` nếu trường nhập giống nhau. Dùng `InvoiceSetupWizard` khi cần chọn dải/mẫu; truyền `InvoiceApiRequestPanel` body, bản xem trước, phản hồi mẫu và `onXmlSelection`. Dùng `LiveInvoiceSend` cho nút gửi thật và response.
5. Thêm API vào menu trong `api-sandbox.tsx`, kiểu action của `LiveInvoiceSend`, rồi viết test cho body/XML/validation và route giả lập upstream. Test giao diện click XML, click lỗi; không bấm gửi thật trong test UI.

Không đưa quy tắc riêng của API mới vào `invoiceIssues()` hoặc `htmlInvoiceIssues()` nếu các API hiện tại không cùng dùng quy tắc đó. Cách này giữ kiểm tra chung ổn định và để mỗi nghiệp vụ mở rộng độc lập.

## Điểm cần xử lý khi mở rộng loại dải

Danh mục dải có `specialInvoice = 4`, nhưng `validate.ts` hiện chỉ chấp nhận 0–3 và `special-rules.ts` chưa có bộ quy tắc Extra riêng cho loại 4. Trước khi dùng dải này để gửi thật, cần xác nhận cấu trúc Extra từ API rồi thêm nhánh kiểm tra và form tương ứng; không áp quy tắc của loại 3 cho loại 4.
