# API `importInvoice` – Thống kê trường đầu vào & điều kiện validate

## Cập nhật sandbox theo nghiệp vụ cung cấp ngày 01/12/2026

Đã đối chiếu phần Chung, A/B và C.1 mục 10–11 của tài liệu mới; riêng Extra đối chiếu thêm `InvoiceXmlValidate.cs` và `ValidateUtils.cs` trong easyinvoice-admin.

- Form/server và bộ kiểm tra XML cùng nhận số dạng mũ; không nhận dấu phân cách hàng nghìn trong XML.
- XML kiểm No/InvNo nguyên, No trong 0–9999, lệ phí Name/Amount và kiểu số, VATAmount có thẻ nhưng rỗng, Extra không phải JSON khi No trống. StoreAddress được nhận nhưng không suy rằng server lưu trường này.
- VATRate cấp hóa đơn được bỏ khi mỗi dòng đã có thuế riêng, ở cả hai lựa chọn mẫu. Có Feature không kế thừa VATRate; không Feature mới kế thừa. VATAmount bằng 0 cũng thuộc điều kiện tự tính khi không Feature, không VATRate riêng và thuế suất hóa đơn dương.
- Đối chiếu tổng tiền theo Feature: bỏ 2/4, trừ 3, giữ dấu tiền của 1/5. Dòng không Feature lấy Total từ Amount khi Total trống/0; cộng theo nhóm thuế rồi làm tròn. Lệch tiền và số tiền viết bằng chữ chỉ là cảnh báo.
- Bộ Gross được kiểm theo từng nhóm đầy đủ ở mục 6.2; thẻ rỗng gây lỗi. Thiếu thẻ thì server tự tính lại nhóm đó. XML dùng `VatAmountKTPVDC` và `VatAmountKTGTT`, khác tên trường C#/DB viết hoa `VATAmount`.
- Bán xe kiểu cũ chỉ cần SKhung/SMay. Chỉ kiểu mới có LTSan/TTTSan/XXu mới bắt tám trường người mua; vẫn kiểm các trường bắt buộc theo XXu/TTTSan. Chuỗi trường tùy chọn dừng ở trường đầu tiên thiếu, theo đúng thứ tự nguồn. Extra có Pos hoặc khóa không thuộc hàng đặc trưng không bị từ chối chỉ vì khóa đó; khóa đặc trưng của loại dải khác vẫn bị từ chối.
- Đổi dải giữ Feature 2/3/4; chỉ hàng thường/trống chuyển sang 5 khi chọn dải đặc thù.

Giới hạn và khác biệt có chủ ý:

- CheckVAT8 dùng snapshot test 18/11/2026: ngoài khoảng là **cảnh báo**, chưa kết luận lỗi server vì chưa đọc cấu hình hiện tại và SkipVat8 của công ty. Kiểm cả hóa đơn, dòng hàng và lệ phí.
- ArisingDate/Feature bỏ trống được nhắc theo tài liệu nhưng không biến thành lỗi API khi API thực tế cho phép mặc định/suy giá trị.
- Giữ các lựa chọn giao diện và luồng nhiều hóa đơn đã được người dùng yêu cầu; không đổi dự án Next.js thành HTML đơn hoặc đưa lại các khối người dùng đã yêu cầu bỏ.
- Bộ kiểm tra liệt kê lỗi cục bộ để hỗ trợ sửa; không mô phỏng thứ tự lỗi đầu tiên trên server, Ikey đã tồn tại, quyền, dải, cấu hình công ty hoặc request đồng thời. Chỉ response thật xác nhận kết quả lưu.
- Các cấu trúc ngoài TT78/Receipt và nhóm đặc thù ngoài 1–3 cần tài liệu riêng; không tự suy cấu trúc Extra chưa được mô tả.

> Nguồn: phân tích code nhánh `EIINTE-5299-…` (ngày 19/11/2026). Chưa test gọi thật.
> Endpoint: `POST /api/publish/importInvoice` – `EInvoice.CAdmin\Api2\Controllers\PublishController.cs:1869`
> Quyền: `Release_invInList` hoặc `Create_inv` (header `Authentication` như các API publish khác).

Ký hiệu cột "Bắt buộc":
- **XSD** = thẻ phải có mặt trong XML (sai → 400 `[XmlFormat]`)
- **V** = bắt buộc có giá trị, do `IsValidInvoiceXmlRequest` check – **chỉ chạy với mẫu TT78 (C68)** và khi config công ty `NotValidateXmlData` ≠ `1`
- **ĐK** = bắt buộc có điều kiện (xem cột điều kiện)

---

## 0. Xác định "loại hóa đơn / form" – quyết định rule nào được áp

Một request được xử lý theo **dải hóa đơn (PublishInvoice) + mẫu (InvTemplate)** mà `Pattern`/`Serial` trỏ tới. Các yếu tố sau quyết định validate:

| Yếu tố | Lấy từ đâu | Ảnh hưởng |
|---|---|---|
| **Ký tự 1 của Pattern** – loại hóa đơn (`PatternInvType`) | Pattern | `1` GTGT · `2` Bán hàng · `3` Bán tài sản công · `4` Bán hàng dự trữ quốc gia · `5` Tem/vé/thẻ · `6` PXK (PXK đi API khác – `InventoryVoucherController`). Rule thuế 8% chỉ áp cho `1`, `2`, `5`; rule `Extra.CheckDiscount` chỉ áp cho `2`. |
| **Ký tự 3-4 của Pattern** – năm | Pattern (vd `1C26TTR` → `26`) | Năm của `ArisingDate` phải trùng. |
| **Ký tự 5 của Pattern = `M`** | Pattern (vd `1C26MAA`) | **Hóa đơn khởi tạo từ máy tính tiền (MTT)** – xem mục 7.3. |
| **Mẫu C68 (TT78)** | `InvCategory.IsC68` của mẫu đăng ký | Có → dùng XSD 78 + toàn bộ validate trường (mục 3-5). Không → XSD cũ, gần như không validate trường. |
| **Class hóa đơn** (`InvTemplate.InvoiceType`) | cấu hình mẫu | `C78InvoiceVAT` (GTGT/bán hàng TT78 – phổ biến nhất), `Receipt` (biên lai), `C78EPit` (chứng từ TNCN – pattern `CTT56`, `03/TNCN`), các class cũ `InvoiceVAT`/`GeneraInvoiceVAT`. |
| **Biên lai** | Pattern bắt đầu `C45-BB`, `C06-BB`, `EBL`, `BLP`, `CTT50` hoặc class `Receipt` | Bộ rule riêng – mục 7.4. |
| **Form một thuế suất / nhiều thuế suất** | `InvTemplate.Is78SingleVATForm` (null → class không chứa `ProductVATInvoice` = một thuế suất). Tên view: `SingleVat78*`, `MultiVAT*78*`, `SaleFull78*`… | Không đổi validate đầu vào, nhưng đổi cách hiểu `VATRate` và bộ Gross – mục 6. |
| **Hóa đơn hàng hóa đặc trưng** | `PublishInvoice.SpecialInvoice` – **cấu hình trên dải**, KHÔNG truyền trong XML | `1` mua bán xe · `2` dịch vụ vận chuyển · `3` vận chuyển trên nền tảng TMĐT. Mục 7.2. |
| **InvoiceView** của mẫu | `RegisterTemp.InvoiceView` | Dùng cho config `NotDiscountForm`; view hoàn thuế `REFUNDVAT78`, `REFUNDVAT78_new`, `VIETAREFUNDVAT78` bỏ rule chiết khấu thương mại – mục 7.5. |

---

## 1. Tham số request (JSON body)

```json
{ "XmlData": "<Invoices>…</Invoices>", "Pattern": "1C26TTR", "Serial": "", "Convert": 0, "updateCus": true }
```

| Trường | Bắt buộc | Mô tả / validate | Lỗi |
|---|---|---|---|
| `XmlData` | ✅ | XML `<Invoices><Inv>[<key/>]<Invoice>…</Invoice></Inv>…</Invoices>`. Tối đa `MaxBlockInv` (appSetting, mặc định 5000) thẻ `<Inv>`. Cùng nội dung gửi lại khi request trước chưa xong bị chặn. | 400 `[XmlFormat]`; 413 "Gói tin chứa số lượng hoá đơn quá lớn"; 400 "Yêu cầu đang được xử lý…" |
| `Pattern` | ❌ | Tự `Trim().ToUpper()`. | 400 "Mẫu (Pattern)/Ký hiệu (Serial) có giá trị không hợp lệ hoặc không khả dụng" |
| `Serial` | ❌ | Không truyền cả 2 → lấy dải khả dụng năm hiện tại (dải có số lớn nhất). Truyền 1 trong 2 → tìm theo cái đó (năm hiện tại nếu chỉ có Serial). Truyền cả 2 → phải khớp dải đang khả dụng. | như trên |
| `Convert` | ❌ (0) | `1` = chuyển TCVN3 → Unicode (sau khi check XSD). | |
| `updateCus` | ❌ (`true`) | Tạo/cập nhật danh mục khách hàng cho HĐ có `CusCode` (bỏ qua nếu config `SkipCreatingUser=1`). | |

**Tiền xử lý trước XSD** – nếu công ty có config `RequestCleanerPrefix` (danh sách alias, phân cách phẩy):

| Cleaner | Tác dụng / lỗi |
|---|---|
| `AmountInWords` | Tự sinh `AmountInWords` từ `Amount` + `CurrencyUnit`. Lỗi nếu `Amount` trống/không phải số, `CurrencyUnit` trống/không hỗ trợ. |
| `AutoMapProduct` | Ghi đè `ProdName`, `ProdPrice`, `ProdUnit`, `VATRate`, `VATRateOther`, `Extra` theo danh mục SP qua `Code`. Lỗi "Mã sp {code} không tồn tại trong hệ thống." |
| `ValidateCusTaxCode` | Tra MST người mua trên CQT. Lỗi "Mã số thuế không hợp lệ, không tồn tại hoặc hiện không thể tra cứu trên CQT…" |
| `AutoMapCusTaxCode` | Tự điền thông tin người mua theo MST. |
| `XmlDataMapping` | Map giá trị mặc định / ánh xạ cho các thẻ CusCode, Buyer, CusName, Email, EmailCC, CusAddress, CusBankName, CusBankNo, CusPhone, CusTaxCode, PaymentMethod, CurrencyUnit, ExchangeRate (config `XmlDataMapping` JSON). |
| `GenerateTaxAuthorityCode` | Xóa `TaxAuthorityCode` nếu đã tồn tại. |
| Khác (theo khách hàng) | Columbia, Vinphaco, DecathlonSwitchPattern, SomTumThai, Hsoft, HsoftFixTotal, NhiDong1, TaxReductionDescription, EnVietServiceFee… |

---

## 2. Thứ tự validate & mã lỗi

| # | Bước | Phạm vi | HTTP / ErrorCode |
|---|---|---|---|
| 1 | Request null | cả request | 400 NullRequest |
| 2 | Chống gửi trùng | cả request | 400 SpamRequest |
| 3 | Tìm dải Pattern/Serial | cả request | 400 InvalidSerialAndPattern |
| 4 | **XSD** (`C78\VATInVoice78_ws.xsd` hoặc `VATInVoice_ws.xsd`) | cả request | 400 XmlFormat |
| 5 | Số lượng `<Inv>` | cả request | 413 OverLoad |
| 6 | **Deserialize** XML → object | cả request | **500 "Có lỗi xảy ra"** nếu sai ngày/số… |
| 7 | `IsValidIkey` | cả request | 400 InvalidDataFormat |
| 8 | BusinessRule (địa điểm KD, mã lý do, CKTM) | theo Ikey | 409 InvalidDataFormat |
| 9 | `IsValidInvoiceXmlRequest` (độ dài/định dạng/bắt buộc) | theo Ikey | 409 InvalidDataFormat |
| 10 | Năm ký hiệu = năm `ArisingDate` | theo Ikey | 409 |
| 11 | `ValidateVatOther` (MTT) | theo Ikey | 409 |
| 12 | Ikey đã tồn tại | theo Ikey | 409 InvalidUpdate |
| 13 | Mã CQT (MTT) | theo Ikey | 409 |
| 14 | Tất cả `ProdName` trống | theo Ikey | 400 NullProd |
| 15 | Ikey lặp trong gói | theo Ikey | 417 DuplicateIkey |
| 16 | `CheckInv` (thuế 8%, năm, KHÁC MTT) | theo Ikey | 409 InvalidDataFormat |
| 17 | Lưu DB | cả request | 500 "Có lỗi xảy ra" (message gốc bị nuốt) |

Response lỗi theo Ikey có dạng `Data.Invoices[] = { Ikey, Message… }` để biết HĐ nào lỗi. **Một HĐ lỗi → cả gói không được lưu.**

---

## 3. Trường cấp hóa đơn `<Invoice>` (TT78 – `C78InvoiceVAT`)

> XSD dùng `xs:all`: mỗi thẻ tối đa 1 lần, thứ tự tự do, **thẻ không khai báo trong XSD sẽ bị từ chối**.
> Thẻ chuỗi: XSD không giới hạn độ dài; giới hạn dưới đây là của bước V.

### 3.1 Khóa & định danh
| Thẻ | Bắt buộc | Kiểu / định dạng | Điều kiện & ghi chú | Lỗi |
|---|---|---|---|---|
| `Ikey` | ✅ luôn | string | Trống thì lấy `<Inv><key>`. Không trùng trong gói. Nếu đã tồn tại: phải **cùng Pattern + Serial** và trạng thái **Mới / Chờ duyệt / Null (đã cấp số chưa ký)** → cập nhật; trạng thái khác → từ chối. | "…bắt buộc phải truyền Khoá hoá đơn (Ikey)…"; "Hoá đơn có ikey … đã tồn tại trên dải hóa đơn…"; "Hoá đơn ở trạng thái … không được phép cập nhật"; "Hoá đơn có khoá bị lặp n lần" |
| `Fkey` | ❌ | `[a-zA-Z0-9.\-_]*` (XSD) | Trống → tự sinh. | XSD |
| `InvNo` | ❌ | integer hoặc rỗng | **Bị bỏ qua** (số HĐ do hệ thống cấp). | |

### 3.2 Người mua
| Thẻ | Bắt buộc | Định dạng / độ dài | Điều kiện & ghi chú | Lỗi |
|---|---|---|---|---|
| `CusName` | ĐK | ≤ 400 | Bắt buộc khi có `CusTaxCode`; hoặc khi `Buyer` trống; HĐ bán xe. | "…Tên đơn vị (CusName) và Tên người mua (Buyer) đang đồng thời bỏ trống"; "…(CusName) không được bỏ trống khi có Mã số thuế người mua…" |
| `Buyer` | ĐK | ≤ 100 | Ít nhất 1 trong `CusName`/`Buyer`. | như trên |
| `CusTaxCode` | ĐK | 10 số, `10số-3số`, hoặc 12 số (CCCD); tự xóa khoảng trắng | Khi có MST → bắt buộc `CusName` + `CusAddress`. Bắt buộc với HĐ bán xe. | "định dạng Mã số thuế người mua (CusTaxCode) không hợp lệ, giá trị hợp lệ gồm 10-14 ký tự … và 12 ký tự với căn cước công dân" |
| `CusCode` | ❌ | ≤ 50; tự xóa khoảng trắng | Trống → = `CusTaxCode`. Có giá trị → tạo/cập nhật danh mục KH. | |
| `CusAddress` | ĐK | ≤ 400 | Bắt buộc khi có `CusTaxCode`; HĐ bán xe. (XSD cũ: luôn bắt buộc) | "…(CusAddress) không được bỏ trống khi có…" |
| `CusPhone` | ĐK | ≤ 20, không check định dạng | Bắt buộc với HĐ bán xe. | |
| `CusBankName` | ❌ | ≤ 400 | | |
| `CusBankNo` | ❌ | ≤ 30 | | |
| `CusEmails` | ❌ | ≤ 255, không check định dạng email | Nhiều email phân cách bởi `,`/`;` | |
| `Email`, `EmailCC` | ❌ | không validate | | |
| `CusIdentification` | ❌ | đúng 9 hoặc 12 chữ số | Số định danh cá nhân người mua | "…(CusIdentification) không đúng định dạng" |
| `PassportNo` | ❌ | ≤ 20 | Có thể lấy từ `Extra.PassportNo` | |
| `BudgetaryRelationshipCode` | ❌ | `^[1-9][a-zA-Z0-9]{6}$` (7 ký tự) | Mã ĐV quan hệ ngân sách; có thể lấy từ `Extra.MDVQHNSach` | "…không đúng định dạng" |
| `ProvinceCode` / `ProvinceName` | ĐK | ≤ 2 / ≤ 50 | Bắt buộc + phải khớp danh mục tỉnh **với HĐ bán xe** | "…không khớp với danh mục tỉnh/thành phố" |
| `CommuneCode` / `CommuneName` | ĐK | ≤ 5 / ≤ 50 | Bắt buộc + phải khớp danh mục phường/xã của tỉnh **với HĐ bán xe** | "…không khớp với danh mục phường/xã của …" |

### 3.3 Thanh toán – ngày – tiền tệ
| Thẻ | Bắt buộc | Định dạng | Điều kiện & ghi chú | Lỗi |
|---|---|---|---|---|
| `PaymentMethod` | ✅ V | ≤ 50, chuỗi tự do (vd `TM`, `CK`, `TM/CK`) | Có giá trị → hệ thống **ép `PaymentType = 9`**. | "…Hình thức thanh toán (PaymentMethod) không được phép để trống" |
| `PaymentType` | ❌ | int | Gửi thẻ rỗng `<PaymentType/>` → **500**. Bị ghi đè = 9 nếu có `PaymentMethod`. | |
| `PaymentStatus` | ❌ | integer hoặc rỗng | | |
| `ArisingDate` | ❌ | **`dd/MM/yyyy`** | Trống → ngày hiện tại. **Năm phải = năm trên ký hiệu** (ký tự 3-4 Pattern). Sai format → **500**. | "Năm trong ngày tạo lập hóa đơn không trùng với năm hóa đơn trên ký hiệu hóa đơn" |
| `CurrencyUnit` | ✅ V | ≤ 3, không có danh sách cố định (thường `VND`, `USD`…) | Biên lai: chỉ `VND`. Ảnh hưởng làm tròn tiền. | "…(CurrencyUnit) không được phép để trống" |
| `ExchangeRate` | ❌ | số | | |

### 3.4 Tiền – thuế (tổng hóa đơn)
| Thẻ | Bắt buộc | Định dạng | Điều kiện & ghi chú | Lỗi |
|---|---|---|---|---|
| `Total` | ✅ XSD | float, **không được rỗng** | Tiền trước thuế. | XSD |
| `VATAmount` | ❌ | float, có thẻ thì không rỗng | Biên lai: phải = 0. | XSD |
| `Amount` | ✅ XSD | float, không rỗng | Tổng thanh toán. | XSD |
| `AmountInWords` | ✅ XSD + V | ≤ 255 (thẻ phải có; V bắt buộc có giá trị) | Có thể tự sinh bằng cleaner `AmountInWords`. | |
| `VATRate` | ❌ | float; giá trị hợp lệ: **`-7, -6, -5, -3, -2, -1, 0, 5, 8, 10`** | Xem bảng mã thuế suất mục 6.1. Không có ở cả HĐ và SP → **500**. `8` bị chặn ngoài thời gian giảm thuế. `-5` → tất cả SP cũng phải `-5`. | "…trường thuế suất (VATRate) của hoá đơn có giá trị không đúng quy định…"; "Giảm trừ thuế 2% từ 10% thành 8% chỉ có thời gian áp dụng …" |
| `VATRateOther` | ĐK | số | Chỉ đọc khi `VATRate = -3`; được kế thừa xuống SP không có `VATRate`. | |
| `Discount` | ❌ | float/rỗng | Tỷ lệ CK chung. | |
| `DiscountAmount` | ❌ | float/rỗng | | |
| `TaxFreeDeductions` | ❌ | float/rỗng | | |
| Bộ **Gross / VatAmount / Amount theo thuế suất** | ❌ | float/rỗng | Xem **mục 6.2**. | |

### 3.5 Bảng kê, địa điểm, cửa hàng, khác
| Thẻ | Bắt buộc | Định dạng | Điều kiện & ghi chú | Lỗi |
|---|---|---|---|---|
| `ListAttachNum` | ĐK | string | **Bắt buộc cùng `ListAttachDate`** khi HĐ không có dòng `Feature=3` mà tổng tiền âm (Feature 1/5) > tổng tiền hàng (HĐ kèm bảng kê chiết khấu). | "…vui lòng nhập đầy đủ thông tin bảng kê, bao gồm ngày bảng kê (ListAttachDate) và số bảng kê (ListAttachNum)." |
| `ListAttachDate` | ĐK | `dd/MM/yyyy` | như trên; sai format → **500**. | |
| `LocationCode` | ❌ | ≤ 5 | Nếu cả 3 thẻ địa điểm trống & config `BusinessLocationInfoForm` có cấu hình theo Pattern → tự điền. | "Cấu hình thông tin địa điểm kinh doanh không hợp lệ." |
| `LocationName` | ❌ | ≤ 400 | ⚠️ Bug: bị bỏ khi `LocationCode` trống (`C78InvoiceVAT.cs:587`). | |
| `LocationAddress` | ❌ | ≤ 400 | | |
| `StoreCode` / `StoreName` | ❌ | ≤ 50 / ≤ 400 | | |
| `ComAddress` | ❌ | ≤ 400 | Ghi đè địa chỉ người bán nếu có. | |
| `TaxAuthorityCode` | ĐK | string | **Chỉ MTT** – xem 7.3. Mẫu khác bị xóa. | |
| `Extra` | ❌ | chuỗi (khuyến nghị JSON) | Nguồn phụ cho `PassportNo`, `MDVQHNSach`. HĐ thường có `Amount < 0` & mọi SP là hàng hóa → tự thêm `TCHDon=5`. | |
| `Note`, `ProfileCode`, `PayOrderOrgTaxCode`, `PayOrderOrgName`, `PayOrderOrgAddress` | ❌ | string | Lưu nguyên. | |
| `InvPattern`, `InvSerial`, `CreateBy`, `CusComName`, `KindOfService`, `BankAccount`, `BankName`, `StoreAddress`, `ComName`, `ComTaxCode`, `ComFax`, `ResourceCode`, `CusCom`, `OrderNo`, `OrderDate`, `ComRelateCode`, `CusRelateCode`, `DecisionCode`, `DecisionDate`, `DecisionAgent`, `SellMethod`, `TransportAddress`, `TransportDateFrom`, `TransportDateTo`, `IdentityCardNumber` | ❌ | string | XSD cho phép nhưng **không được map – bị bỏ qua**. | |
| `Products` | ✅ thực tế | | Thiếu thẻ → **500**. | |
| `InvoiceFees` | ❌ | | Mục 5. | |

### 3.6 Thẻ **KHÔNG có** trong XSD 78 (gửi lên → 400 XmlFormat)
`BusinessProdGroupCode` (cả cấp HĐ và SP), `Type`, `Hidden`, `IsExportInvoice`, `AdjustReplaceReasonCode`, `InvoiceType`, `Name`, `Serial`, `Pattern`; ở `Product`: `CurrencyUnit`, `ExchangeRate`.

> Hệ quả: qua `importInvoice` hóa đơn luôn là **hóa đơn gốc (Type thường)** → các rule điều chỉnh/thay thế (bắt buộc `Feature`, mã lý do `AdjustReplaceReasonCode`, `Extra` phải JSON) **không chạy tới** ở API này – chúng dành cho API điều chỉnh/thay thế.

---

## 4. Trường dòng sản phẩm `<Products><Product>`

| Thẻ | Bắt buộc | Định dạng | Điều kiện & ghi chú | Lỗi |
|---|---|---|---|---|
| `ProdName` | ✅ XSD + V | ≤ 500 | Tất cả dòng đều trống tên → 400 NullProd. | "…dòng sản phẩm số n, trường … (ProdName) không được phép để trống" |
| `Amount` | ✅ XSD | float không rỗng | Thành tiền sau thuế của dòng. | XSD |
| `No` | ❌ | integer 0 – 9999 | Trống → lấy `Extra.Pos` (Extra phải JSON, nếu không → **500**). | "…Số thứ tự (No) giá trị lớn hơn 9999" |
| `Code` | ❌ | ≤ 50 | Dùng cho `AutoMapProduct`. | |
| `ProdUnit` | ❌ | ≤ 50 | | |
| `ProdQuantity` | ❌ | float/rỗng, dấu chấm thập phân | **Không check SL × ĐG = Thành tiền.** | |
| `ProdPrice` | ❌ | float/rỗng | | |
| `Total` | ❌ | float/rỗng | Trống/0 → = `Amount` (khi không có `Feature`). | |
| `VATAmount` | ❌ | float/rỗng | 0 & có thuế suất dương → tự tính `Total × VATRate%` (khi không có `Feature`). | |
| `DiscountAmount` | ❌ | float/rỗng | | |
| `Discount` | ❌ | float/rỗng (%) | > 100 → **500** khi lưu. | |
| `VATRate` | ❌ (kế thừa) | **integer** (vd `5.5` → lỗi XSD); hợp lệ: `-7,-6,-5,-3,-2,-1,0,5,8,10` | Trống → lấy `VATRate` HĐ (cả 2 trống → **500**). Không được `8` ngoài thời gian giảm thuế. `-5` thì toàn HĐ phải `-5`. | "…dòng sản phẩm số n, trường thuế suất (VATRate)…" (⚠️ số dòng báo lệch +1) |
| `VATRateOther` | ĐK | 0 – 99.99, ≤ 2 số thập phân | Bắt buộc khi `VATRate = -3`. | "trường giá trị thuế suất khác (VATRateOther) … hợp lệ từ 0 - 99.99"; MTT: "Thuế suất KHÁC yêu cầu bắt buộc nhập giá trị AB.CD đối với Hoá đơn MTT" |
| `Feature` | ❌ | integer **1-5** (0 không hợp lệ) | Xem 4.1. | "…Tính chất sản phẩm (Feature) có giá trị không hợp lệ, các giá trị hợp lệ từ 1 đến 5" |
| `IsSum` | ❌ | integer | `1` = khuyến mại (khi không gửi `Feature`). | |
| `Extra` | ❌/ĐK | chuỗi (JSON) | Bắt buộc & có cấu trúc với **hàng hóa đặc trưng** (7.2). HĐ thường không được chứa key đặc trưng. | "hoá đơn thông thường không được chứa thông tin sản phẩm có tính chất Hàng hóa đặc trưng" |

### 4.1 Tính chất `Feature`
| Giá trị | Ý nghĩa | Xử lý |
|---|---|---|
| `1` | Hàng hóa, dịch vụ | Tính vào Gross. `Amount < 0` được coi là chiết khấu khi check bảng kê. |
| `2` | Khuyến mại | Gross tính = 0. |
| `3` | Chiết khấu thương mại | Hệ thống **tự đổi `Total`, `VATAmount`, `Amount` thành âm**. Tổng CK không được vượt tổng hàng hóa; có `Feature=3` mà không có hàng hóa → lỗi. |
| `4` | Ghi chú, diễn giải | Gross tính = 0. |
| `5` | Hàng hóa đặc trưng | Chỉ hợp lệ khi dải là HĐ đặc trưng (7.2). |
| (không gửi) | Định dạng cũ | Tự suy: `IsSum=1` → 2; `Amount<0` → 3; `Amount=0` → 4; còn lại → 1. |

Lỗi chiết khấu (bỏ qua bằng config `NotDiscountForm`): "Dữ liệu không hợp lệ, số tiền chiết khấu vượt quá giá trị hàng hoá, dịch vụ. Vui lòng kiểm tra lại!"

---

## 5. Phí / lệ phí `<InvoiceFees><InvoiceFee>` (tùy chọn)
| Thẻ | Bắt buộc | Định dạng | Ghi chú |
|---|---|---|---|
| `Name` | ✅ XSD | ≤ 100 | "…dòng lệ phí số n, trường Tên loại phí (Name) vượt quá 100 ký tự" |
| `Amount` | ✅ XSD | float | Làm tròn theo `CurrencyUnit` |
| `FeeRate`, `VATRate`, `VATRateOther`, `VATAmount`, `TotalCharge` | ❌ | float/rỗng | `VATRate`/`FeeRate` = 8 bị chặn ngoài thời gian giảm thuế. |

---

## 6. Thuế suất & bộ Gross theo từng form

### 6.1 Mã thuế suất (`VATRateEnum`)
| Giá trị | Ý nghĩa | Bộ Gross tương ứng (Tiền trước thuế / Thuế / Tổng) |
|---|---|---|
| `10` | Thuế 10% | `GrossValue10` / `VatAmount10` / `Amount10` |
| `8` | Thuế 8% (giảm thuế – chỉ trong thời gian cho phép) | `GrossValue8` / `VatAmount8` / `Amount8` |
| `5` | Thuế 5% | `GrossValue5` / `VatAmount5` / `Amount5` |
| `0` | Thuế 0% | `GrossValue0` / `VatAmount0` / `Amount0` |
| `-1` | Không chịu thuế (KCT) | `GrossValue` / `VatAmountNoVAT` / `AmountNoVAT` |
| `-2` | Không kê khai nộp thuế (KKKNT) | `GrossValueNDeclared` / `VatAmountNDeclared` / `AmountNDeclared` |
| `-3` | Thuế khác / nhà thầu (KHAC) – kèm `VATRateOther` | `GrossValueContractor` / `VatAmountContractor` / `AmountOther` |
| `-5` | Cho thuê tài chính (CTTC) | `GrossCTTC` / `VatAmountCTTC` / `AmountCTTC` |
| `-6` | Không thuộc phạm vi điều chỉnh của Luật thuế (KTPVDC) | `GrossKTPVDC` / `VatAmountKTPVDC` / `AmountKTPVDC` |
| `-7` | Không tính vào giá tính thuế GTGT (KTGTT) | `GrossKTGTT` / `VatAmountKTGTT` / `AmountKTGTT` |

Rule riêng:
- **8%**: với Pattern loại `1`, `2`, `5`, nếu `ArisingDate` nằm **ngoài** các khoảng trong config hệ thống `CheckVat8` → không được dùng 8 (cả HĐ, SP, phí). Tắt bằng config công ty `SkipVat8=1`.
- **Bán hàng (loại 2)**: `Extra.CheckDiscount = "1"` (giảm 20% mức tỷ lệ % tính thuế) cũng chỉ được dùng trong thời gian cho phép như trên.
- **-5 CTTC**: HĐ và mọi dòng SP phải cùng `-5`.
- **-3 KHAC**: `VATRateOther` bắt buộc, 0-99.99.

### 6.2 Bộ Gross – có cần gửi không?
Class `C78InvoiceVAT` / `Receipt` / `C78EPit` dùng `GrossValueXMLHandler` (`SDS.Core\utils\GrossValueXMLHandler.cs`) cộng dồn **theo từng dòng SP** (`VATRate` của dòng). Các nhóm thẻ được xét **độc lập**:

| Nhóm | Điều kiện "đã gửi" (phải có **đủ tất cả** thẻ trong nhóm) | Nếu đủ | Nếu thiếu ≥ 1 thẻ |
|---|---|---|---|
| A. Gross + VAT chính | `GrossValue, GrossValue0, GrossValue5, GrossValue10, GrossValueNDeclared, GrossValueContractor, VatAmount0, VatAmount5, VatAmount10, VatAmountNDeclared, VatAmountContractor` | Lấy giá trị từ XML cho các thuế suất **có xuất hiện trong SP** | Tự tính = tổng `Total`/`VATAmount` các dòng theo thuế suất |
| B. KCT | `VatAmountNoVAT, AmountNoVAT` | lấy từ XML | tự tính |
| C. Amount TT78 | `Amount0, Amount5, Amount10, AmountNDeclared, AmountOther` | lấy từ XML | tự tính = tổng `Amount` dòng |
| D. 8% | `GrossValue8, VatAmount8, Amount8` | lấy từ XML | tự tính |
| E. CTTC | `GrossCTTC, VatAmountCTTC, AmountCTTC` | lấy từ XML | tự tính |
| F. KTPVDC | `GrossKTPVDC, VatAmountKTPVDC, AmountKTPVDC` | lấy từ XML | tự tính |
| G. KTGTT | `GrossKTGTT, VatAmountKTGTT, AmountKTGTT` | lấy từ XML | tự tính |

Lưu ý:
- **Sandbox gửi đủ nhóm Gross tương ứng** qua serializer dùng chung cho Import, ImportAndIssue, Replace và Adjust. Mẫu một thuế lấy `Total/VATAmount/Amount` cấp hóa đơn, riêng `VatAmount0 = 0`. Mẫu nhiều thuế theo `GrossValueXMLHandler`: cộng số tiền từng dòng theo thuế suất, trừ dòng chiết khấu, bỏ khuyến mại/ghi chú; giữ `Amount` từng dòng, không tính lại thành `Gross + VAT` và không cộng phí theo nhánh `isCalFee` của filler khác. Nhóm không phát sinh nhưng bắt buộc đi kèm được gửi bằng 0; nhóm 8%, CTTC, KTPVDC, KTGTT được gửi độc lập khi có phát sinh. Giữ tối đa 6 chữ số thập phân của bộ Gross gửi lên, không làm tròn thêm theo tiền tệ.
- Khi gửi đủ nhóm, **không có check khớp** giữa Gross gửi lên và tổng các dòng.
- Gửi đủ nhóm nhưng có thẻ **rỗng** (XSD cho phép) → `Convert.ToDecimal("")` → **500**.
- Dòng `Feature = 2` (KM) và `4` (ghi chú) tính 0 vào Gross.
- Không tự tính → làm tròn theo `CurrencyUnit`.

### 6.3 Form một thuế suất vs nhiều thuế suất
| | Form **một thuế suất** (`SingleVat78*`, `SaleFull78*`…) | Form **nhiều thuế suất** (`MultiVAT*78*`) |
|---|---|---|
| Xác định | `InvTemplate.Is78SingleVATForm = true` (hoặc class không chứa `ProductVATInvoice`) | ngược lại |
| `VATRate` cấp HĐ | Nên truyền – là thuế suất chung, dòng SP không có `VATRate` sẽ kế thừa | Có thể bỏ; mỗi dòng truyền `VATRate` riêng |
| `VATRate` cấp SP | Có thể bỏ | **Nên truyền từng dòng** (nếu cả HĐ và dòng đều trống → 500) |
| Gross | Chỉ 1 nhóm thuế có giá trị | Nhiều nhóm có giá trị, tách theo dòng |
| Validate đầu vào | **Giống nhau** – API không chặn việc gửi nhiều thuế suất vào form một thuế suất. Khác biệt chỉ thể hiện ở hiển thị/báo cáo. | |
| Bán hàng (loại 2) | Thường `VATRate = -1`/không thuế; có thể dùng `Extra.CheckDiscount` | |

---

## 7. Rule riêng theo loại hóa đơn

### 7.1 Hóa đơn GTGT / bán hàng thông thường (TT78)
Áp dụng toàn bộ mục 3-6. Không được có `Feature = 5` hoặc key đặc trưng trong `Extra`.

### 7.2 Hóa đơn hàng hóa đặc trưng (`PublishInvoice.SpecialInvoice` của dải = 1/2/3)
- Dòng hàng đặc trưng phải `Feature = 5` và `Extra` (JSON) **không trống**, chỉ chứa key của đúng loại đặc trưng của dải.
- Dòng `Feature ≠ 5` không được chứa key đặc trưng ("…vui lòng nhập đúng tính chất hàng hoá đặc trưng").

**(1) Mua bán xe – bản mới** (khi `Extra` có `LTSan`/`TTTSan`/`XXu`):

| Key `Extra` | Bắt buộc | Định dạng | Ý nghĩa |
|---|---|---|---|
| `SKhung` | ✅ | ≤ 50 | Số khung |
| `SMay` | ✅ | ≤ 50 | Số máy |
| `LTSan` | ✅ | `1` hoặc `2` | Loại tài sản |
| `TTTSan` | ✅ | `0` hoặc `1` | Tình trạng tài sản |
| `XXu` | ✅ | `0` hoặc `1` | Xuất xứ (0 trong nước / 1 nhập khẩu) |
| `SSPKTCLXXuong` | ĐK: `XXu=0` | ≤ 200 | Số phiếu KTCL xuất xưởng |
| `SGCNATKThuat` | ĐK: `XXu=1` | ≤ 200 | Số GCN ATKT |
| `MNSXuat` | ĐK: `TTTSan=1` | ≤ 2 | Mã nước sản xuất |
| `TLTSDKy` | ĐK: `TTTSan=1` | ≤ 200 | Tài liệu tài sản đăng ký |
| `NSXuat` | ĐK: `TTTSan=1` | số nguyên 1901 – (năm hiện tại + 1) | Năm sản xuất |
| `TTMai` | ĐK: `TTTSan=1` | ≤ 300 | |
| `TNHieu` | ĐK: `TTTSan=1` | ≤ 200 | Tên nhãn hiệu |
| `KLXe` | ĐK: `TTTSan=1` | ≤ 50 | Khối lượng xe |
| `TTLVHCSuat` | ĐK: `TTTSan=1` | ≤ 10 | |
| `TTai` | ĐK: `TTTSan=1` | `^\d{1,7}(\.\d{1,2})?$` | Tải trọng |
| `SCNgoi` | ĐK: `TTTSan=1` | `^\d{1,4}$` | Số chỗ ngồi |
| `SBKSoat` | ĐK: `TTTSan=1` | ≤ 20 | Số biển kiểm soát |

Cấp hóa đơn (bán xe bản mới) bắt buộc thêm: `CusName`, `CusTaxCode`, `CusAddress`, `CusPhone`, `ProvinceCode`, `ProvinceName`, `CommuneCode`, `CommuneName` (tỉnh/xã phải khớp danh mục).
Lỗi: "…trường {X} là bắt buộc khi hóa đơn là hóa đơn hàng hóa đặc trưng loại hoá đơn mua bán xe"; "…trường {X} là bắt buộc khi {field} có giá trị {v}"; "…trường extra {Desc} ({Key}) là bắt buộc!".
⚠️ Bug: nếu thiếu key tùy chọn đầu tiên, các key sau không được check.

**(1) Mua bán xe – bản cũ**: `SKhung`, `SMay` bắt buộc (≤ 50).
**(2) Dịch vụ vận chuyển**: `BKSPTVChuyen` (biển kiểm soát phương tiện) bắt buộc, ≤ 200.
**(3) Vận chuyển trên nền tảng TMĐT**: `TNGHang`, `DCNGHang`, `MSTNGHang`, `MDDNGHang` bắt buộc, ≤ 200 mỗi key.

### 7.3 Hóa đơn khởi tạo từ máy tính tiền (MTT – Pattern ký tự 5 = `M`, vd `1C26MAA`)
| Trường | Rule | Lỗi |
|---|---|---|
| `VATRateOther` (dòng có `VATRate=-3`) | Bắt buộc, dạng `AB.CD` (`^(\d{1,2}(\.\d{0,2})?\|\.\d{1,2})$`) | "Thuế suất KHÁC yêu cầu bắt buộc nhập giá trị AB.CD đối với Hoá đơn MTT…"; "Dòng số 1: Vui lòng nhập giá trị cột K đối với hoá đơn MTT" (số dòng luôn = 1) |
| `TaxAuthorityCode` | Tùy chọn. Nếu có:<br>• Dải phải đã đăng ký mã CQT MTT (`CashRegisterTaxAuthorityCode`)<br>• Dài đúng **23 ký tự**<br>• Bắt đầu bằng `M{ký tự 1 Pattern}-{năm 2 số}-{mã CQT của dải}-` (vd `M1-26-XXXXX-…`)<br>• **11 ký tự cuối** (từ vị trí 13) phải là số<br>• **Chưa tồn tại** ở HĐ khác (`Utils.cs:1702`) | "…Dải hóa đơn {pattern} mã cơ quan thuế chưa được đăng ký!"; "…Mã cơ quan thuế phải là 23 ký tự, CQT quy định!"; "…Mã cơ quan thuế không hợp lệ!"; "…Chuỗi 11 ký tự cuối phải là số!"; "…Mã cơ quan thuế đã tồn tại hóa đơn số … mẫu số …!" |
| `Ikey` | Vẫn bắt buộc (code có nhánh lấy `Ikey = TaxAuthorityCode` nhưng không chạy tới vì đã check Ikey trước). | |
| Còn lại | Như HĐ GTGT/bán hàng thường (cùng XSD 78). | |

### 7.4 Biên lai (Pattern `C45-BB`, `C06-BB`, `EBL`, `BLP`, `CTT50` hoặc class `Receipt`)
Dùng `ReceiptXmlValidate` thay cho mục 3-4:
| Trường | Rule |
|---|---|
| `CusTaxCode` | Nếu có: 10 / 10-3 / 12 số |
| `PaymentMethod` | Bắt buộc, ≤ 50 |
| `BudgetaryRelationshipCode` | `^[1-9][a-zA-Z0-9]{6}$` |
| `CusIdentification` | 9 hoặc 12 số |
| `PassportNo` | ≤ 20 |
| `VATRate` | **Phải = -1** |
| `VATAmount` | **Phải = 0** |
| `CurrencyUnit` | Nếu có: **`VND`** |
| `Total` (HĐ & dòng) | ≥ 0 |
| `Feature` (dòng) | Trống, `1` hoặc `4` |

### 7.5 Hóa đơn kiêm tờ khai hoàn thuế (view `REFUNDVAT78`, `REFUNDVAT78_new`, `VIETAREFUNDVAT78`)
- Không áp rule tự gắn `TCHDon=5` (HĐ chiết khấu thương mại).
- Validate trường như HĐ GTGT thường.

### 7.6 Mẫu không phải TT78 (XSD cũ `VATInVoice_ws.xsd`)
- Bắt buộc XSD: `CusAddress`, `PaymentMethod` (≥ 1 ký tự), `VATRate` (integer), `VATAmount`, `Total`, `Amount`, `AmountInWords`.
- Không có các thẻ địa điểm, cửa hàng, tỉnh/xã, bảng kê, CTTC/KTPVDC/KTGTT, `TaxAuthorityCode`, `CusIdentification`, `PassportNo`, `BudgetaryRelationshipCode`, `InvoiceFees`; dòng SP không có `Feature`, `No`, `VATRateOther`.
- Gần như **không validate trường** (mục 3-5 không chạy).

### 7.7 Chứng từ khấu trừ thuế TNCN (`CTT56`, `03/TNCN`) – class `C78EPit`
Dùng XSD 78; `CTT56` không được coi là C68 nên không chạy validate trường; `03/TNCN` không check năm theo Pattern. (Không phân tích sâu trong tài liệu này.)

---

## 8. Config công ty ảnh hưởng validate
| Key | Tác dụng |
|---|---|
| `NotValidateXmlData = 1` | Tắt validate trường mục 3-5 (vẫn check chiết khấu). |
| `NotDiscountForm` = danh sách InvoiceView | Tắt check chiết khấu / bảng kê / gắn `TCHDon=5` cho các view đó. |
| `SkipVat8 = 1` | Tắt check thuế 8% ngoài thời gian. |
| `CheckVat8` (config hệ thống) | Các khoảng ngày cho phép thuế 8% / giảm 20%. |
| `BusinessLocationInfoForm` | Tự điền thông tin địa điểm kinh doanh theo Pattern. |
| `DefaultAdjustReplaceReason` | Mã lý do mặc định (dành cho HĐ điều chỉnh/thay thế). |
| `RequestCleanerPrefix` / `GeneralRequestCleanerPrefix` | Bật các cleaner (mục 1). |
| `XmlDataMapping` | Map giá trị mặc định cho thẻ người mua/thanh toán. |
| `SkipCreatingUser = 1` | Không tạo danh mục khách hàng. |
| `InsertEmptyInvoiceAPI = 1` | Cấp số ngay khi import (Status = Null). |
| appSetting `MaxBlockInv` | Số HĐ tối đa/gói (mặc định 5000). |

---

## 9. Các trường hợp trả 500 "Có lỗi xảy ra" (lỗi dữ liệu nhưng không báo rõ)
1. `ArisingDate` / `ListAttachDate` sai định dạng `dd/MM/yyyy`.
2. Thẻ `<PaymentType/>` rỗng.
3. Thiếu thẻ `<Products>`.
4. Dòng SP không có `VATRate` và HĐ cũng không có `VATRate` (dòng không có `Feature`).
5. Thiếu `No` và `Extra` không phải JSON.
6. Gửi đủ một nhóm Gross nhưng có thẻ rỗng.
7. `Discount` dòng > 100%.
8. Mọi lỗi khi lưu DB.

## 10. Không có validate (cần lưu ý khi tích hợp)
- Định dạng email, số điện thoại.
- `ProdQuantity × ProdPrice = Total`; `Total + VATAmount = Amount`; tổng HĐ = tổng dòng; Gross = tổng dòng.
- Nội dung `AmountInWords` khớp `Amount`.
- Danh sách giá trị `CurrencyUnit` (trừ biên lai).

## 11. Bug phát hiện
| Vị trí | Mô tả |
|---|---|
| `C78InvoiceVAT.cs:587` | `LocationName` chỉ được gán khi `LocationCode` có giá trị. |
| `ValidateUtils.cs:1293-1299` | Số dòng trong lỗi VATRate dòng SP lệch +1. |
| `ValidateUtils.cs:1183` | Thiếu key tùy chọn đầu tiên của HĐ bán xe → bỏ qua check các key sau. |
| `Utils.cs` (`CheckInv`) | Lỗi MTT luôn báo "Dòng số 1". |
| `InvoiceBaseService`1.cs:3093` | Lỗi chiết khấu > 100% bị nuốt thành "Không thể lưu hóa đơn…" → controller trả 500 chung; log ở `PublishController.cs:2329` không bao giờ chạy. |
| `PublishController.cs:2079` | HĐ được add vào list trước khi check năm & VAT khác (không gây lưu sai vì sau đó vẫn chặn cả gói). |

---

## 12. Ví dụ XML tối thiểu hợp lệ (GTGT TT78, một thuế suất)
```xml
<Invoices>
  <Inv>
    <Invoice>
      <Ikey>HD0001</Ikey>
      <CusName>Công ty ABC</CusName>
      <CusAddress>Hà Nội</CusAddress>
      <CusTaxCode>0106987432</CusTaxCode>
      <PaymentMethod>TM/CK</PaymentMethod>
      <ArisingDate>11/11/2026</ArisingDate>
      <CurrencyUnit>VND</CurrencyUnit>
      <Products>
        <Product>
          <No>1</No>
          <Feature>1</Feature>
          <ProdName>Trám răng</ProdName>
          <ProdUnit>Cái</ProdUnit>
          <ProdQuantity>1</ProdQuantity>
          <ProdPrice>1000000</ProdPrice>
          <Total>1000000</Total>
          <VATRate>-1</VATRate>
          <VATAmount>0</VATAmount>
          <Amount>1000000</Amount>
        </Product>
      </Products>
      <Total>1000000</Total>
      <VATRate>-1</VATRate>
      <VATAmount>0</VATAmount>
      <Amount>1000000</Amount>
      <AmountInWords>Một triệu đồng</AmountInWords>
    </Invoice>
  </Inv>
</Invoices>
```

### Đối chiếu mẫu request đã gửi (`Pattern = 1C26TTR`)
| Vấn đề | Kết quả |
|---|---|
| `<BusinessProdGroupCode>` trong `<Product>` | ❌ 400 `[XmlFormat]` – thẻ không có trong XSD. Bỏ thẻ hoặc đưa vào `Extra`. |
| Thiếu `<CurrencyUnit>` | ❌ 409 – bắt buộc với mẫu TT78 (trừ khi `NotValidateXmlData=1`). |
| `LocationName` khi có `LocationCode=29` | ✅ được lưu (bug chỉ xảy ra khi `LocationCode` trống). |
| `ArisingDate 11/11/2026` vs `1C26…` | ✅ cùng năm. |
| `VATRate -1`, `Feature 1`, `CusTaxCode` 10 số có `CusName` + `CusAddress` | ✅ |
| `CusIdentification 091307006293` (12 số) | ✅ |
| `ListAttachNum`/`ListAttachDate` | ✅ không bắt buộc ở case này, định dạng ngày đúng. |

---

## 13. Cấu trúc Response

Nguồn: `EInvoice.CAdmin\Api\ApiResponse.cs`. Trường có `EmitDefaultValue = false` sẽ **không xuất hiện** trong JSON khi null/mặc định.

### 13.1 Khung chung `Response`
| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `Status` | int | **`2`** thành công · **`4`** lỗi dữ liệu/nghiệp vụ · **`5`** lỗi hệ thống (500) · lỗi xác thực (401) trả `Status = 5` dạng chuỗi riêng |
| `Message` | string | `"Ok"` hoặc thông báo lỗi |
| `Data` | object | `ResponseData` (ẩn khi null) |
| `ErrorCode` | int | `0` khi thành công; xem bảng 13.4 |

### 13.2 Thành công – HTTP 200
```json
{
  "Status": 2,
  "Message": "Ok",
  "ErrorCode": 0,
  "Data": {
    "Pattern": "1C26TTR",
    "Serial": "C26TTR",
    "Ikeys": ["hungduynguyen3"],
    "Invoices": [
      {
        "Pattern": "1C26TTR",
        "Serial": "C26TTR",
        "No": "0",
        "Ikey": "hungduynguyen3",
        "ArisingDate": "11/11/2026",
        "IssueDate": "…",
        "CustomerName": "c234",
        "CustomerAddress": "test",
        "CustomerCode": "0106987432",
        "CustomerTaxCode": "0106987432",
        "Buyer": "test",
        "Total": 1000000,
        "TaxAmount": 0,
        "Amount": 1000000,
        "LookupCode": "<Fkey>",
        "LinkView": null,
        "ModifiedDate": "dd/MM/yyyy HH:mm:ss",
        "IsSentTCTSummary": false,
        "TCTCheckStatus": "Chưa gửi thuế",
        "TCTErrorMessage": null,
        "TaxAuthorityCode": null,
        "CusIdentification": "091307006293",
        "BudgetaryRelationshipCode": null,
        "PassportNo": null,
        "InvoiceStatus": 0,
        "PublishedBy": null,
        "Type": 0,
        "AdjustReplaceReasonCode": null,
        "ProvinceCode": null, "ProvinceName": null, "CommuneCode": null, "CommuneName": null
      }
    ]
  }
}
```
(Giá trị minh họa – `Serial`, `IssueDate`, `Type` phụ thuộc dải và dữ liệu thực.)

**`Data` (`ResponseData`) khi import thành công:**
| Trường | Ý nghĩa |
|---|---|
| `Pattern`, `Serial` | Dải thực tế đã dùng (đã tự chọn nếu request không truyền) |
| `Ikeys` | Mảng Ikey đã lưu |
| `Invoices[]` | `ResponseInvoiceInfo` – mỗi HĐ một phần tử |

**`Invoices[]` (`ResponseInvoiceInfo`):**
| Trường | Nguồn / định dạng | Ghi chú |
|---|---|---|
| `Pattern`, `Serial` | dải | |
| `No` | Số HĐ, chuỗi | `"0"` khi chưa cấp số. Định dạng theo config công ty `NoFormat` (vd `{0:0000000}`) nếu khớp regex `{0:(0+)}` |
| `Ikey` | | |
| `ArisingDate` | `dd/MM/yyyy` | |
| `IssueDate` | `PublishDate`, `dd/MM/yyyy` | Chưa phát hành → giá trị mặc định của hệ thống |
| `CustomerName` ← `CusName`; `CustomerAddress` ← `CusAddress`; `CustomerCode` ← `CusCode`; `CustomerTaxCode` ← `CusTaxCode`; `Buyer` | | **Tên khác với thẻ XML** |
| `Total`; `TaxAmount` ← `VATAmount`; `Amount` | decimal | |
| `LookupCode` | = `Fkey` (mã tra cứu) | |
| `LinkView` | null ở API này | |
| `ModifiedDate` | `dd/MM/yyyy HH:mm:ss` | |
| `InvoiceStatus` | int – bảng 13.5 | `Null (-1)` được **trả ra thành `0`** |
| `TCTCheckStatus` | chuỗi cố định: `"Chưa gửi thuế"` / `"Không hợp lệ"` (-2) / `"Đang kiểm tra"` (-1) / `"Chưa xử lý"` (0) / `"Hợp lệ"` (1) | |
| `TCTErrorMessage`, `IsSentTCTSummary` | | |
| `TaxAuthorityCode`, `CusIdentification`, `BudgetaryRelationshipCode`, `PassportNo`, `StoreCode`*, `StoreName`*, `ProvinceCode`, `ProvinceName`, `CommuneCode`, `CommuneName`, `AdjustReplaceReasonCode` | | (*) ẩn khi null |
| `PublishedBy` | người phát hành | |
| `Type` | int loại HĐ (0 = gốc) | |
| `Extra` | | **Chỉ trả khi config công ty `ResponseApiIncludeExtra = 1`** |
| `Html`, `DocumentStatus` | | Không dùng ở API này (ẩn) |

### 13.3 Lỗi
**Lỗi cả request** (`Data` không có):
```json
{ "Status": 4, "Message": "[XmlFormat] - …", "ErrorCode": 127 }
```

**Lỗi theo từng hóa đơn** (`Data.KeyInvoiceMsg` = map `Ikey → thông báo lỗi`):
```json
{
  "Status": 4,
  "Message": "Định dạng dữ liệu không hợp lệ",
  "ErrorCode": 129,
  "Data": {
    "Pattern": "1C26TTR",
    "Serial": "C26TTR",
    "KeyInvoiceMsg": {
      "hungduynguyen3": "Dữ liệu không hợp lệ, trường Đơn vị tiền tệ (CurrencyUnit) không được phép để trống"
    }
  }
}
```

| Trường hợp | HTTP | `Status` | `ErrorCode` | `Message` | `Data` |
|---|---|---|---|---|---|
| Request null | 400 | 4 | 100 | "Request đang bỏ trống…" | – |
| Gửi trùng | 400 | 4 | 193 | "Yêu cầu đang được xử lý…" | – |
| Sai dải | 400 | 4 | 117 | "Mẫu (Pattern)/Ký hiệu (Serial)…" | – |
| Sai XSD | 400 | 4 | 127 | "[XmlFormat] - …" | – |
| Quá số lượng | 413 | 4 | 192 | "Gói tin chứa số lượng hoá đơn quá lớn" | – |
| Thiếu Ikey | 400 | 4 | 129 | "…bắt buộc phải truyền Khoá hoá đơn (Ikey)…" | – |
| BusinessException (cleaner, …) | 400 | 4 | 129 | message của exception | – |
| Ikey đã tồn tại khác dải / sai trạng thái | **409** | 4 | **163** | "Thao tác cập nhật không hợp lệ" | `KeyInvoiceMsg` |
| Tất cả ProdName trống | 400 | 4 | **105** | "Tên tất cả các sản phẩm đang bỏ trống" | `KeyInvoiceMsg` |
| Lỗi dữ liệu theo HĐ (rule, độ dài, định dạng, năm, VAT khác, MTT) | **409** | 4 | **129** | "Định dạng dữ liệu không hợp lệ" | `KeyInvoiceMsg` |
| Trùng Ikey trong gói | **417** | 4 | **125** | "Hoá đơn bị trùng khoá" | `KeyInvoiceMsg` |
| `CheckInv` (thuế 8%, …) | **409** | 4 | 129 | "Định dạng dữ liệu không hợp lệ" | `KeyInvoiceMsg` |
| Lỗi hệ thống / deserialize / lưu DB | 500 | 5 | **199** | "Có lỗi xảy ra" | – |
| Sai xác thực / quyền | 401 | 5 | 175 / 176 / 177 / 178 / 503 | (chuỗi JSON riêng, `ErrorCode` là **string**) | – |

> Lưu ý: các nhóm lỗi trả theo thứ tự ưu tiên – có lỗi `InvalidUpdate` (163) thì chỉ trả nhóm đó, chưa trả các lỗi 129 cùng lúc.

### 13.4 Bảng `ErrorCode` liên quan (`EInvoice.CAdmin\ApiErrorCode.cs`)
| Code | Tên | Mô tả |
|---|---|---|
| 0 | – | Thành công |
| 100 | NullRequest | Request đang bỏ trống |
| 104 | NullName | Tên đơn vị và Tên người mua đồng thời bỏ trống (khai báo nhưng API này dùng 129) |
| 105 | NullProd | Tên tất cả các sản phẩm đang bỏ trống |
| 117 | InvalidSerialAndPattern | Pattern/Serial không hợp lệ hoặc không khả dụng |
| 125 | DuplicateIkey | Hoá đơn bị trùng khoá |
| 127 | XmlFormat | Sai XmlFormat |
| 129 | InvalidDataFormat | Định dạng dữ liệu không hợp lệ |
| 163 | InvalidUpdate | Thao tác cập nhật không hợp lệ |
| 175 | InvalidAuthenticationString | Chuỗi xác thực không hợp lệ |
| 176 | SystemDidNotCreate | Hệ thống chưa được khởi tạo |
| 177 | InvalidAccount | Tài khoản không hợp lệ hoặc chưa kích hoạt |
| 178 | InvalidAccountRules | Tài khoản không có quyền |
| 192 | OverLoad | Gói tin chứa số lượng hoá đơn quá lớn |
| 193 | SpamRequest | Yêu cầu đang được xử lý |
| 199 | ServerError | Có lỗi xảy ra |
| 503 | – | Hệ thống đang bảo trì (từ bước xác thực) |

### 13.5 `InvoiceStatus`
| Giá trị | Tên | Ý nghĩa | Cho phép import cập nhật? |
|---|---|---|---|
| -1 | Null | Chờ ký số (đã cấp số) – **trả ra là 0** | ✅ |
| 0 | NewInv | Mới tạo lập | ✅ |
| 1 | SignedInv | Đã ký số | ❌ |
| 2 | InUseInv | Đã khai báo thuế | ❌ |
| 3 | ReplacedInv | Bị thay thế | ❌ |
| 4 | AdjustedInv | Bị điều chỉnh | ❌ |
| 5 | CanceledInv | Bị hủy | ❌ |
| 6 | ApprovedInv | Đã duyệt | ✅ (sau cập nhật trạng thái về `Null` nếu đã có số, ngược lại `NewInv`) |

---

## 14. Các giá trị / danh sách đang **cố định (hard-code)** trong code

### 14.1 Giá trị hệ thống **tự gán / ghi đè** (truyền gì cũng bị thay)
| Trường | Giá trị cố định | Vị trí |
|---|---|---|
| `No` (số HĐ) | `0` với HĐ mới; giữ số cũ khi cập nhật; config `InsertEmptyInvoiceAPI=1` → cấp số ngay + `Status = Null` | `PublishController.cs:2043, 2111, 2307` |
| `Name` (tên loại HĐ) | Lấy `RegisterTemp.NameInvoice` của dải | `:2044` |
| `Pattern`, `Serial` | Lấy theo dải tìm được | `:2045-2046` |
| `CreateBy` | Username tài khoản gọi API | `:2047` |
| `StoreId` | `StoreId` của user gọi API | `:2051` |
| `Fkey` | Trống → tự sinh `Utils.GenUnique` | `:2048` |
| `PaymentType` | **`9`** khi có `PaymentMethod` | `SDS.Core\Utils.cs:179` |
| `ProdType` (dòng SP) | **`1`** | `C78InvoiceVAT.cs:265` |
| `TaxAuthorityCode` | **`null`** nếu không phải mẫu MTT | `PublishController.cs:2160` |
| `Status` khi cập nhật HĐ `ApprovedInv` | `Null` (nếu `No > 0`) hoặc `NewInv` | `:2116-2119` |
| `CreateDate`, `Version`, `id` khi cập nhật | Giữ của bản cũ; `ModifiedDate = Now` | `:2111-2115` |
| `ArisingDate` | Trống → `DateTime.Now` | `C78InvoiceVAT.cs:462-465` |
| `CusCode` | Trống → = `CusTaxCode` | `:389-393` |
| `CusCode`, `CusTaxCode` | Xóa toàn bộ khoảng trắng | `:389-393` |
| `EmailCC` | Trim khoảng trắng và dấu `,` | `:413-414` |
| `ComAddress` | Ghi đè địa chỉ người bán nếu có giá trị | `:402-410` |
| Dòng `Feature=3` | `Total`, `VATAmount`, `Amount` ép **âm** | `:281-286` |
| Dòng không có `Feature` | `Feature` tự suy (IsSum=1→2, Amount<0→3, Amount=0→4, còn lại→1); `Total` trống → = `Amount`; `VATAmount=0` → tự tính `Total × VATRate%` | `:300-329, 339-359` |
| Dòng không có `VATRate` | Kế thừa `VATRate` (và `VATRateOther` nếu `-3`) của HĐ | `:309-321` |
| Dòng `Feature=2` / `4` | Tính **0** vào bộ Gross | `:331-334` |
| `Extra` (HĐ thường, `Amount<0`, mọi dòng hàng hóa) | Thêm `"TCHDon": 5` | `InvoiceTradeDiscountTypeRule.cs` |
| `Extra` không phải JSON trong trường hợp trên | Bọc thành `{"OriginalExtra": "…"}` | `TradeDiscountInvoiceExtraMerger.cs` |
| Bộ Gross (khi thiếu nhóm) | Tự tính + làm tròn theo `CurrencyUnit` | `GrossValueXMLHandler.cs` |
| `Name`, `Serial`, `Pattern`, `GrossValue*`… thẻ map trong XML | Bị ghi đè/tính lại | |

### 14.2 Danh sách giá trị cố định dùng để kiểm tra (`Contains` / so khớp)
| Mục | Danh sách cố định | Vị trí |
|---|---|---|
| Thuế suất hợp lệ | `-7, -6, -5, -3, -2, -1, 0, 5, 8, 10` (enum `VATRateEnum`) | `SDS.Core\utils\VATRateEnum.cs` |
| Tính chất SP `Feature` | `1, 2, 3, 4, 5` | `SDS.Core\Domain\ProdFeature.cs` |
| Biên lai – `Feature` | `null, 1, 4` | `ReceiptXmlValidate.cs:95` |
| Biên lai – `VATRate` / `VATAmount` / `CurrencyUnit` | `-1` / `0` / `VND` | `ReceiptXmlValidate.cs` |
| Prefix Pattern biên lai | `C45-BB`, `C06-BB`, `EBL`, `BLP`, `CTT50` | `SDS.Core\Utils.cs:1636` |
| Prefix Pattern TNCN | `CTT56` (không phải C68), `03/TNCN` (là C68) | `Utils.cs:1607, 1629` |
| Loại HĐ (ký tự 1 Pattern) áp rule thuế 8% | `1`, `2`, `5` | `Utils.cs:2898-2903` |
| Loại HĐ áp rule `Extra.CheckDiscount` | `2` | `Utils.cs:2919` |
| Vị trí ký tự trong Pattern | `[0]` loại HĐ · `[2..3]` năm · `[4] == 'M'` MTT | `InvServiceFactory.cs:476`, `Utils.cs:1285, 2971` |
| Mã CQT MTT | Bắt đầu `"M"`, dài **23**, dạng `M{loại}-{yy}-{mã dải}-{11 số}` | `Utils.cs:81-82, 1702-1739` |
| InvoiceView hoàn thuế (bỏ rule CKTM) | `REFUNDVAT78_new`, `REFUNDVAT78`, `VIETAREFUNDVAT78` | `Utils.cs:4017-4031` |
| Trạng thái được phép cập nhật | `NewInv (0)`, `Null (-1)`, `ApprovedInv (6)` | `PublishController.cs:2107-2109` |
| Mã lý do điều chỉnh/thay thế bị chặn | `1, 2, 3, 9, 10, 12` | `AdjustReplaceReasonCodeResolver.cs:16` |
| Loại HĐ đặc trưng | `1` mua bán xe · `2` vận chuyển · `3` vận chuyển TMĐT | `SDS.Core\Enums\InvSpecialType.cs` |
| Key `Extra` bán xe | `SKhung, SMay, LTSan, TTTSan, XXu, SGCNATKThuat, SSPKTCLXXuong, MNSXuat, TLTSDKy, NSXuat, TTMai, TNHieu, KLXe, TTLVHCSuat, TTai, SCNgoi, SBKSoat` | `InvoiceXmlValidate.cs:56-86` |
| Giá trị `LTSan` / `TTTSan` / `XXu` | `1,2` / `0,1` / `0,1` | `InvoiceXmlValidate.cs` |
| Key `Extra` vận chuyển / TMĐT | `BKSPTVChuyen` / `TNGHang, DCNGHang, MSTNGHang, MDDNGHang` | `InvoiceXmlValidate.cs` |
| `TCTCheckStatus` → chuỗi | `-2 "Không hợp lệ"`, `-1 "Đang kiểm tra"`, `0 "Chưa xử lý"`, `1 "Hợp lệ"`, null `"Chưa gửi thuế"` | `ApiResponse.cs:306-312` |
| Thẻ được `XmlDataMapping` hỗ trợ | `CusCode, Buyer, CusName, Email, EmailCC, CusAddress, CusBankName, CusBankNo, CusPhone, CusTaxCode, PaymentMethod, CurrencyUnit, ExchangeRate` | `XmlDataMappingRequestCleaner.cs:17-32` |
| Thẻ tự bọc CDATA | `CusCode, Buyer, CusName, CusBankName, CusPhone, CusAddress, Code, ProdName, ProdUnit, Extra, Name, BankName…` | `DataHelper.cs:225-244` |

### 14.3 Định dạng / ngưỡng cố định
| Mục | Giá trị | Vị trí |
|---|---|---|
| Định dạng ngày nhập | `dd/MM/yyyy` (`ArisingDate`, `ListAttachDate`) | `C78InvoiceVAT.cs:462, 481` |
| Định dạng ngày trả ra | `dd/MM/yyyy`; `ModifiedDate`: `dd/MM/yyyy HH:mm:ss` | `ApiResponse.cs` |
| `CusTaxCode` | `^\d{10}([-]\d{3})?$` hoặc `^\d{12}$` | `ValidateUtils.cs:1217-1270` |
| `CusIdentification` | `^\d{9}$` hoặc `^\d{12}$` | `InvoiceXmlValidate.cs:25` |
| `BudgetaryRelationshipCode` | `^[1-9]{1}[a-zA-Z0-9]{6}$` | `InvoiceXmlValidate.cs:26` |
| `Fkey` | `([a-zA-Z0-9.\-_])*` | XSD 78 |
| `VATRateOther` | 0 ≤ x < 100, ≤ 2 số thập phân; MTT: `^(\d{1,2}(\.\d{0,2})?\|\.\d{1,2})$` | `ValidateUtils.cs:1309`, `Utils.cs:2845` |
| `No` (dòng) | 0 – 9999 | `ValidateUtils.cs:1921-1926` |
| `NSXuat` | 1901 – (năm hiện tại + 1) | `ValidateUtils.cs:1944-1960` |
| `TTai` / `SCNgoi` | `^\d{1,7}(\.\d{1,2})?$` / `^\d{1,4}$` | `InvoiceXmlValidate.cs` |
| `Discount` dòng | ≤ 100 | `Utils.cs:3431-3438` |
| Số HĐ / gói | `MaxBlockInv` (appSetting), mặc định **5000** | `PublishController.cs:1996-1997` |
| Chống gửi trùng | Cache MD5 của `XmlData` tối đa **3 phút**; bị xóa ngay khi request xử lý xong (`APIAuthenticate.OnActionExecuted`) → thực tế chỉ chặn khi request trước **đang chạy** | `ValidateUtils.cs:762-788`, `APIAuthenticateAttribute.cs:281-289` |
| Thời hạn token xác thực | `epoch` lệch ≤ **5000 giây**; `nonce` không dùng lại | `SecurityManager.cs:18` |
| Độ dài tối đa từng trường | Bảng mục 3-5 (vd `CusName` 400, `Buyer` 100, `ProdName` 500, `CusPhone` 20…) | `InvoiceXmlValidate.cs:13-46` |
