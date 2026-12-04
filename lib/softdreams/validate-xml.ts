import { xmlFormIssues } from "./xml-form-rules";
import { isApiNumber } from "./api-number";
import { amountInWordsVnd } from "./amount-in-words";
import { vat8SnapshotWarning } from "./vat8-snapshot";
import { roundInvoiceMoney } from "./multi-vat";
import { GROSS_XML_BUNDLES } from "./invoice-gross";
import { ADJUST_REPLACE_REASON_CODES } from "./adjust-replace-reasons";
import {
  initialReplacement,
  replacementParameterIssues,
  replacementDateIssues,
  type ReplacementOptions,
} from "./replacement-invoice";
import { SOFTDREAMS_APIS } from "./endpoints";
export type XmlIssue = {
  level: "error" | "warning";
  path: string;
  message: string;
  suggestion: string;
};
export type XmlOptions = {
  household: boolean;
  businessCustomer: boolean;
  specialGoods: boolean;
  api?: string;
  profile?: string;
  specialInvoice?: string;
  pattern?: string;
  serial?: string;
  vatMode?: "single" | "multi";
  vatModes?: ("single" | "multi")[];
  operation?: "replacement";
  originalDate?: string;
};
export type XmlReport = {
  issues: XmlIssue[];
  invoices: number;
  formatted: string;
  normalizedXml?: string;
  extractedFromRequest?: boolean;
};
const XML_API_PATHS = {
  invoice: [SOFTDREAMS_APIS.invoice.path],
  "import-and-issue": [
    SOFTDREAMS_APIS["import-and-issue"].path,
    "/api/publish/importAndPublishInvoice",
  ],
  "replace-invoice": [SOFTDREAMS_APIS["replace-invoice"].path],
  "adjust-invoice": [SOFTDREAMS_APIS["adjust-invoice"].path],
} as const;
const children = (node: Element, name: string) =>
  Array.from(node.children).filter((child) => child.tagName === name);
const text = (node: Element, name: string) =>
  children(node, name)[0]?.textContent?.trim() || "";
const invoiceTags = new Set(
  "Ikey Fkey InvNo LocationCode LocationName LocationAddress StoreCode StoreName CusCode Buyer CusName CusEmails Email EmailCC CusAddress CusBankName CusBankNo CusPhone CusTaxCode CusIdentification PassportNo ProvinceCode ProvinceName CommuneCode CommuneName PaymentMethod ArisingDate ExchangeRate CurrencyUnit Extra Products Total VATRate VATRateOther VATAmount Amount Discount DiscountAmount AmountInWords ListAttachNum ListAttachDate GrossValue GrossValue0 GrossValue5 GrossValue8 GrossValue10 GrossValueNDeclared GrossValueContractor VatAmount0 VatAmount5 VatAmount8 VatAmount10 VatAmountNDeclared VatAmountContractor Amount0 Amount5 Amount8 Amount10 AmountNDeclared AmountOther GrossCTTC VatAmountCTTC AmountCTTC".split(
    " ",
  ),
);
const productTags = new Set(
  "Code No Feature IsSum ProdName ProdUnit ProdQuantity ProdPrice Discount DiscountAmount Total VATRate VATRateOther VATAmount Amount Extra".split(
    " ",
  ),
);
for (const name of "PaymentType PaymentStatus BudgetaryRelationshipCode TaxFreeDeductions ComAddress TaxAuthorityCode Note ProfileCode PayOrderOrgTaxCode PayOrderOrgName PayOrderOrgAddress InvoiceFees VatAmountNoVAT AmountNoVAT GrossKTPVDC VatAmountKTPVDC AmountKTPVDC GrossKTGTT VatAmountKTGTT AmountKTGTT".split(
  " ",
))
  invoiceTags.add(name);
for (const name of ["StoreAddress"])
  invoiceTags.add(name);

// Không dùng regex để phân tích XML; DOMParser kiểm tra cú pháp trước khi chạy nghiệp vụ.
export function validateXmlDocument(
  document: Document,
  options: XmlOptions,
): XmlReport {
  const issues: XmlIssue[] = [];
  const add = (
    level: XmlIssue["level"],
    path: string,
    message: string,
    suggestion: string,
  ) => issues.push({ level, path, message, suggestion });
  const error = (path: string, message: string, suggestion: string) =>
    add("error", path, message, suggestion);
  const warn = (path: string, message: string, suggestion: string) =>
    add("warning", path, message, suggestion);
  const root = document.documentElement;
  if (options.api === "replace-invoice" || options.api === "adjust-invoice") {
    const adjusting = options.api === "adjust-invoice";
    const rootName = adjusting ? "AdjustInv" : "ReplaceInv";
    const issue = (path: string, message: string): XmlIssue => ({
      level: "error",
      path,
      message,
      suggestion: `Đối chiếu XML gốc ${rootName} và các tham số ${adjusting ? "adjustInvoice" : "replaceInvoice"}.`,
    });
    if (!root || root.tagName !== rootName || root.namespaceURI)
      return {
        issues: [
          issue(
            "/",
            `XML ${adjusting ? "điều chỉnh" : "thay thế"} phải có gốc ${rootName}, không có Invoices/Inv.`,
          ),
        ],
        invoices: 0,
        formatted: "",
      };
    const adapted = document.implementation.createDocument(null, "Invoices");
    const wrapper = adapted.createElement("Inv"),
      invoice = adapted.createElement("Invoice");
    wrapper.appendChild(invoice);
    adapted.documentElement.appendChild(wrapper);
    for (const child of Array.from(root.children))
      if (
        !["AdjustReplaceReasonCode", "ProcessInvNote", "key", "Type"].includes(
          child.tagName,
        )
      )
        invoice.appendChild(adapted.importNode(child, true));
    if (!text(root, "Ikey") && text(root, "key")) {
      let key = children(invoice, "Ikey")[0];
      if (!key) {
        key = adapted.createElement("Ikey");
        invoice.appendChild(key);
      }
      key.textContent = text(root, "key");
    }
    const report = validateXmlDocument(adapted, {
      ...options,
      api: "invoice",
      operation: "replacement",
    });
    report.issues = report.issues
      .filter((item) => !item.message.includes("CheckVAT8"))
      .map((item) => ({
        ...item,
        path: item.path.replace("/Invoices/Inv[1]/Invoice", "/" + rootName),
      }));
    if (adjusting && !text(root, "ArisingDate"))
      report.issues.unshift(
        issue(
          "/AdjustInv/ArisingDate",
          "ArisingDate bắt buộc trong form điều chỉnh.",
        ),
      );
    if (adjusting)
      Array.from(root.querySelectorAll("Products > Product")).forEach(
        (product, index) => {
          if (!text(product, "Feature"))
            report.issues.unshift(
              issue(
                `/AdjustInv/Products/Product[${index + 1}]/Feature`,
                `Feature của sản phẩm ${index + 1} bắt buộc trong form điều chỉnh.`,
              ),
            );
        },
      );
    if (adjusting && !["2", "3", "4"].includes(text(root, "Type")))
      report.issues.unshift(
        issue(
          "/AdjustInv/Type",
          "Type điều chỉnh bắt buộc là 2 (tăng), 3 (giảm) hoặc 4 (thông tin).",
        ),
      );
    if (adjusting && children(root, "Type").length > 1)
      report.issues.unshift(issue("/AdjustInv/Type", "Thẻ Type bị lặp."));
    if (adjusting && isApiNumber(text(root, "Amount"))) {
      const amount = Number(text(root, "Amount"));
      const expected = amount > 0 ? "2" : amount < 0 ? "3" : "4";
      if (
        ["2", "3", "4"].includes(text(root, "Type")) &&
        text(root, "Type") !== expected
      )
        report.issues.unshift(
          issue(
            "/AdjustInv/Type",
            `Type không khớp dấu của Amount: số tiền ${amount > 0 ? "dương cần Type 2" : amount < 0 ? "âm cần Type 3" : "bằng 0 cần Type 4"}.`,
          ),
        );
    }
    const reason = text(root, "AdjustReplaceReasonCode"),
      invNo = text(root, "InvNo");
    for (const name of ["AdjustReplaceReasonCode", "ProcessInvNote", "key"])
      if (children(root, name).length > 1)
        report.issues.unshift(
          issue("/" + rootName + "/" + name, "Thẻ " + name + " bị lặp."),
        );
    if (
      reason &&
      (reason !== "0" && !ADJUST_REPLACE_REASON_CODES.has(reason))
    )
      report.issues.unshift(
        issue(
          "/ReplaceInv/AdjustReplaceReasonCode",
          "Mã lý do không hợp lệ hoặc không tồn tại trong danh mục quy định của Cơ quan Thuế.",
        ),
      );
    if (
      invNo &&
      (!/^\+?\d+$/.test(invNo) ||
        Number(invNo) <= 0 ||
        !Number.isSafeInteger(Number(invNo)))
    )
      report.issues.unshift(
        issue("/ReplaceInv/InvNo", "InvNo phải là số nguyên dương."),
      );
    if (!children(root, "VATAmount").length)
      report.issues.unshift(
        issue(
          "/ReplaceInv/VATAmount",
          "Thiếu thẻ VATAmount bắt buộc của XSD thay thế.",
        ),
      );
    if (invNo)
      report.issues.push({
        level: "warning",
        path: "/ReplaceInv/InvNo",
        message:
          "Chỉ dùng khi công ty bật InsertToStrip, nếu không API trả 412.",
        suggestion: "Xác minh cấu hình công ty trước khi gọi thật.",
      });
    if (!reason || Number(reason) === 0)
      report.issues.push({
        level: "warning",
        path: "/ReplaceInv/AdjustReplaceReasonCode",
        message:
          "Mã lý do đang bỏ trống hoặc bằng 0; kết quả phụ thuộc cấu hình mặc định và giai đoạn chuyển đổi trên server.",
        suggestion: "Chọn mã lý do phù hợp từ danh mục điều chỉnh/thay thế.",
      });
    report.issues.push({
      level: "warning",
      path: "/Request",
      message:
        "XML không xác minh được Ikey/RelatedInvoice gốc, HSM, trạng thái gốc/CQT hoặc quyền ký.",
      suggestion:
        "Kiểm tra thông tin hóa đơn gốc trong JSON request; thuế 8% đối chiếu theo ngày gốc.",
    });
    if (adjusting)
      report.issues = report.issues.map((item) => ({
        ...item,
        path: item.path.replace("/ReplaceInv", "/AdjustInv"),
        message: item.message
          .replaceAll("thay thế", "điều chỉnh")
          .replaceAll("replaceInvoice", "adjustInvoice"),
      }));
    return report;
  }
  if (!root || root.tagName !== "Invoices" || root.namespaceURI) {
    error(
      "/",
      "Thẻ gốc phải là Invoices và không có namespace.",
      "Dùng <Invoices><Inv><Invoice>...</Invoice></Inv></Invoices>.",
    );
    return { issues, invoices: 0, formatted: "" };
  }
  const required = (node: Element, name: string, path: string) => {
    if (!text(node, name))
      error(
        path + "/" + name,
        "Thiếu hoặc rỗng thẻ " + name + ".",
        "Bổ sung giá trị cho <" + name + ">.",
      );
  };
  const inspect = (node: Element, allowed: Set<string>, path: string) => {
    const seen = new Set<string>();
    for (const child of Array.from(node.children)) {
      const childPath = path + "/" + child.tagName;
      if (!allowed.has(child.tagName) || child.namespaceURI)
        error(
          childPath,
          "Thẻ không đúng tên hoặc sai vị trí.",
          "Kiểm tra chữ hoa/thường và chuyển thẻ về đúng cấp theo tài liệu importInvoice.",
        );
      if (seen.has(child.tagName))
        error(
          childPath,
          "Thẻ bị lặp.",
          "Giữ một thẻ " + child.tagName + " tại cấp này.",
        );
      seen.add(child.tagName);
      if (
        !["Products", "InvoiceFees"].includes(child.tagName) &&
        child.children.length
      )
        error(
          childPath,
          "Thẻ dữ liệu có thẻ con không hợp lệ.",
          "Escape ký tự <, >, & hoặc dùng CDATA cho nội dung.",
        );
    }
  };
  const number = (
    node: Element,
    name: string,
    path: string,
    mandatory = true,
  ) => {
    const value = text(node, name);
    if (!value && !mandatory) return undefined;
    if (!value || !isApiNumber(value)) {
      error(
        path + "/" + name,
        "Cần giá trị số hợp lệ.",
        "Dùng dấu chấm thập phân, không dùng dấu phân cách hàng nghìn.",
      );
      return undefined;
    }
    return Number(value);
  };
  const compare = (
    path: string,
    actual: number | undefined,
    expected: number | undefined,
    label: string,
  ) => {
    if (
      actual !== undefined &&
      expected !== undefined &&
      Math.abs(actual - expected) > 0.01
    ) {
      warn(
        path,
        label +
          ": đang là " +
          actual +
          ", đối chiếu ra " +
          Number(expected.toFixed(4)) +
          ".",
        "Kiểm tra chiết khấu, loại dòng Feature và quy tắc làm tròn; điều chỉnh giá trị theo nghiệp vụ thực tế.",
      );
    }
  };
  const date = (node: Element, name: string, path: string) => {
    const value = text(node, name);
    if (!value) return;
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    const iso = match ? match[3] + "-" + match[2] + "-" + match[1] : "";
    if (
      !match ||
      !Number.isFinite(Date.parse(iso)) ||
      new Date(iso).toISOString().slice(0, 10) !== iso
    )
      error(
        path + "/" + name,
        "Ngày không hợp lệ hoặc sai định dạng.",
        "Dùng dd/MM/yyyy, ví dụ 19/11/2026.",
      );
  };
  const extra = (node: Element, path: string) => {
    const value = text(node, "Extra");
    if (!value) return;
    try {
      const parsed = JSON.parse(value);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error();
    } catch {
      if (value.startsWith("{"))
        warn(
          path + "/Extra",
          "Extra có dạng JSON nhưng chưa hợp lệ.",
          "Sửa JSON hoặc giữ dưới dạng ghi chú; hóa đơn thường cho phép chuỗi văn bản.",
        );
    }
  };
  for (const child of Array.from(root.children)) {
    if (child.tagName !== "Inv")
      error(
        "/Invoices/" + child.tagName,
        "Invoices chỉ chứa các thẻ Inv.",
        "Bọc mỗi Invoice trong một Inv.",
      );
  }
  const wrappers = children(root, "Inv");
  if (!wrappers.length)
    error(
      "/Invoices",
      "Chưa có hóa đơn.",
      "Thêm ít nhất một <Inv><Invoice>...</Invoice></Inv>.",
    );
  if (wrappers.length > 5000)
    error(
      "/Invoices",
      options.api === "import-and-issue"
        ? "Gói tin chứa số lượng hoá đơn quá lớn."
        : "Vượt giới hạn 5000 hóa đơn/request.",
      "Chia thành nhiều request tối đa 5000 hóa đơn.",
    );
  else if (options.api === "import-and-issue" && wrappers.length > 50)
    warn(
      "/Invoices",
      "Khuyến nghị tối đa 50 hóa đơn mỗi request.",
      "Chia gói để dễ đối chiếu và hạn chế phát hành một phần khi lỗi ký.",
    );
  const keys = new Set<string>();
  let count = 0;
  wrappers.forEach((wrapper, index) => {
    const vatMode = options.vatModes?.[index] ?? options.vatMode ?? "single";
    const path = "/Invoices/Inv[" + (index + 1) + "]/Invoice";
    const invoices = children(wrapper, "Invoice");
    if (
      invoices.length !== 1 ||
      Array.from(wrapper.children).some(
        (child) => !["Invoice", "key"].includes(child.tagName),
      )
    )
      error(
        path,
        "Mỗi Inv cần một Invoice, có thể kèm thẻ key.",
        "Tách từng Invoice thành một Inv riêng.",
      );
    invoices.forEach((invoice) => {
      count++;
      inspect(invoice, invoiceTags, path);
      const integer = (node: Element, name: string, nodePath: string) => {
        const raw = text(node, name);
        if (
          raw &&
          (!/^[+-]?\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)))
        )
          error(
            nodePath + "/" + name,
            name + " phải là số nguyên.",
            "Nhập số nguyên, không dùng số thập phân hoặc dạng mũ.",
          );
      };
      if (options.api !== "import-and-issue") integer(invoice, "InvNo", path);
      if (
        options.api === "import-and-issue" &&
        text(invoice, "InvNo") &&
        (!/^\+?\d+$/.test(text(invoice, "InvNo")) ||
          Number(text(invoice, "InvNo")) <= 0 ||
          !Number.isSafeInteger(Number(text(invoice, "InvNo"))))
      )
        error(
          path + "/InvNo",
          "InvNo phải là số nguyên dương.",
          "Nhập số nguyên dương hoặc bỏ thẻ InvNo.",
        );
      if (children(invoice, "VATAmount").length && !text(invoice, "VATAmount"))
        number(invoice, "VATAmount", path);
      for (const name of ["Discount", "DiscountAmount", "TaxFreeDeductions"])
        number(invoice, name, path, false);
      for (const { tags: group } of GROSS_XML_BUNDLES) {
        const present = group.filter((name) => children(invoice, name).length);
        if (!present.length) continue;
        if (present.length < group.length)
          warn(
            path + "/" + group[0],
            "Bộ Gross chưa đủ nhóm thẻ; API tự tính lại nhóm này.",
            "Gửi đủ các thẻ: " + group.join(", ") + ", hoặc bỏ toàn bộ nhóm.",
          );
        else group.forEach((name) => number(invoice, name, path));
      }
      const feeContainers = children(invoice, "InvoiceFees");
      if (feeContainers[0])
        for (const [i, fee] of Array.from(
          feeContainers[0].children,
        ).entries()) {
          const fp = path + "/InvoiceFees/InvoiceFee[" + (i + 1) + "]";
          if (fee.tagName !== "InvoiceFee")
            error(
              fp,
              "InvoiceFees chỉ chứa InvoiceFee.",
              "Đặt mỗi lệ phí trong một thẻ InvoiceFee.",
            );
          inspect(
            fee,
            new Set([
              "Name",
              "Amount",
              "FeeRate",
              "VATRate",
              "VATRateOther",
              "VATAmount",
              "TotalCharge",
            ]),
            fp,
          );
          required(fee, "Name", fp);
          number(fee, "Amount", fp);
          for (const name of [
            "FeeRate",
            "VATRate",
            "VATRateOther",
            "VATAmount",
            "TotalCharge",
          ])
            number(fee, name, fp, false);
        }
      issues.push(...xmlFormIssues(invoice, wrapper, options, path));
      if (!text(invoice, "Ikey") && !text(wrapper, "key"))
        required(invoice, "Ikey", path);
      required(invoice, "PaymentMethod", path);
      const key = text(invoice, "Ikey") || text(wrapper, "key");
      if (key && keys.has(key))
        error(
          path + "/Ikey",
          "Ikey bị trùng trong XML.",
          "Dùng Ikey duy nhất cho mỗi hóa đơn.",
        );
      keys.add(key);
      if (!text(invoice, "ArisingDate"))
        warn(
          path + "/ArisingDate",
          "Không có ngày phát sinh; API mặc định ngày hiện tại.",
          "Bổ sung ngày nếu cần xác định chính xác ngày lập.",
        );
      date(invoice, "ArisingDate", path);
      date(invoice, "ListAttachDate", path);
      if (options.household)
        for (const name of ["LocationCode", "LocationName", "LocationAddress"])
          required(invoice, name, path);
      if (options.businessCustomer) required(invoice, "CusTaxCode", path);
      if (options.profile !== "receipt") {
        required(invoice, "CurrencyUnit", path);
        required(invoice, "AmountInWords", path);
        if (!text(invoice, "Buyer") && !text(invoice, "CusName"))
          required(invoice, "CusName", path);
        if (text(invoice, "CusTaxCode")) {
          required(invoice, "CusName", path);
          required(invoice, "CusAddress", path);
        }
      }
      if (
        children(invoice, "PaymentType").length &&
        !text(invoice, "PaymentType")
      )
        error(
          path + "/PaymentType",
          "PaymentType rỗng có thể gây lỗi 500.",
          "Bỏ thẻ hoặc gửi số nguyên.",
        );
      if (text(invoice, "InvNo") && Number(text(invoice, "InvNo")) !== 0) {
        if (options.api === "import-and-issue")
          warn(
            path + "/InvNo",
            "Chỉ dùng khi công ty bật InsertToStrip, nếu không API trả 412.",
            "Xác minh dải chờ ký và cấu hình công ty.",
          );
        else
          warn(
            path + "/InvNo",
            "Import tạo hóa đơn nháp chưa cấp số.",
            "Để InvNo rỗng hoặc 0 theo mẫu; không coi đây là thao tác phát hành.",
          );
      }
      extra(invoice, path);
      if (text(invoice, "ExchangeRate")) {
        const rate = number(invoice, "ExchangeRate", path);
        if (rate !== undefined && rate <= 0)
          error(
            path + "/ExchangeRate",
            "Tỷ giá phải lớn hơn 0.",
            "Nhập tỷ giá hợp lệ.",
          );
      }
      const checkVat = (
        node: Element,
        nodePath: string,
        inherited?: { rate: number; other: string },
      ) => {
        const ownRate = text(node, "VATRate");
        const rate = ownRate
          ? number(node, "VATRate", nodePath, false)
          : inherited?.rate;
        if (rate === -3) {
          const ownOther = text(node, "VATRateOther");
          const otherText = ownRate ? ownOther : (inherited?.other ?? "");
          const other = ownRate
            ? number(node, "VATRateOther", nodePath)
            : otherText
              ? Number(otherText)
              : undefined;
          const otherFormat =
            options.pattern?.trim().toUpperCase()[4] === "M"
              ? /^(?:\d{1,2}(?:\.\d{0,2})?|\.\d{1,2})$/
              : /^\d{1,2}(?:\.\d{1,2})?$/;
          if (other === undefined || !Number.isFinite(other))
            error(
              nodePath + "/VATRateOther",
              "Thiếu VATRateOther cho thuế suất KHÁC (-3).",
              ownRate
                ? "Bổ sung VATRateOther tại cùng cấp với VATRate."
                : "Bổ sung VATRateOther ở cấp hóa đơn để dòng kế thừa.",
            );
          else if (other < 0 || other > 99.99 || !otherFormat.test(otherText))
            error(
              nodePath + "/VATRateOther",
              "Thuế suất khác cần từ 0 đến 99.99, tối đa 2 số thập phân.",
              "Nhập VATRateOther theo phần trăm.",
            );
        } else if (
          rate !== undefined &&
          ![-7, -6, -5, -3, -2, -1, 0, 5, 8, 10].includes(rate)
        ) {
          warn(
            nodePath + "/VATRate",
            "Mã thuế suất chưa có quy tắc đối chiếu trong bộ kiểm tra.",
            "Đối chiếu phụ lục VII.3 của mẫu hóa đơn; không tự đổi mã thuế.",
          );
        }
        return rate;
      };
      const invoiceVatText = text(invoice, "VATRate");
      const invoiceVat = checkVat(invoice, path);
      const containers = children(invoice, "Products");
      const products = containers[0] ? children(containers[0], "Product") : [];
      if (!products.length)
        error(
          path + "/Products",
          "Không có dòng Product.",
          "Bổ sung <Products><Product>...</Product></Products>.",
        );
      if (containers[0])
        for (const child of Array.from(containers[0].children))
          if (child.tagName !== "Product")
            error(
              path + "/Products/" + child.tagName,
              "Thẻ con của Products phải là Product.",
              "Đổi tên hoặc chuyển thẻ về đúng vị trí.",
            );
      let sumTotal = 0,
        sumVat = 0,
        sumAmount = 0,
        canSum = true;
      const sumsByRate = new Map<
        number | undefined,
        { total: number; vat: number; amount: number }
      >();
      const effectiveRates: Array<number | undefined> = [];
      products.forEach((product, i) => {
        const pp = path + "/Products/Product[" + (i + 1) + "]";
        inspect(product, productTags, pp);
        integer(product, "No", pp);
        const no = text(product, "No");
        if (no && (Number(no) < 0 || Number(no) > 9999))
          error(
            pp + "/No",
            "No phải từ 0 đến 9999.",
            "Đánh số thứ tự dòng trong khoảng 0–9999.",
          );
        if (!no && text(product, "Extra")) {
          try {
            JSON.parse(text(product, "Extra"));
          } catch {
            error(
              pp + "/Extra",
              "HTTP 500: Extra không phải JSON khi dòng không có No.",
              "Gửi No hoặc sửa Extra thành JSON hợp lệ để API đọc Pos.",
            );
          }
        }
        if (!text(product, "Feature"))
          warn(
            pp + "/Feature",
            "Theo tài liệu tích hợp nên gửi Feature; API thực tế tự suy từ Amount khi không gửi.",
            "Khai Feature nếu cần xác định rõ tính chất dòng.",
          );
        required(product, "ProdName", pp);
        const total = number(product, "Total", pp, false);
        const vat = number(product, "VATAmount", pp, false);
        const amount = number(product, "Amount", pp);
        const ownRateText = text(product, "VATRate");
        const feature = text(product, "Feature");
        const inheritedVat =
          invoiceVat !== undefined
            ? { rate: invoiceVat, other: text(invoice, "VATRateOther") }
            : undefined;
        const parsedRate = ownRateText ? checkVat(product, pp) : undefined;
        const rate = parsedRate ?? (feature ? 0 : invoiceVat);
        effectiveRates.push(rate);
        if (rate === undefined)
          error(
            pp + "/VATRate",
            "Thiếu VATRate ở cả dòng và hóa đơn; API có thể trả lỗi 500.",
            "Gửi VATRate tại dòng hoặc cấp Invoice.",
          );
        else if (!ownRateText && invoiceVat === -3 && !feature)
          checkVat(product, pp, inheritedVat);
        if (rate !== undefined && !Number.isInteger(rate))
          error(
            pp + "/VATRate",
            "VATRate dòng phải là số nguyên.",
            "Dùng mã -7,-6,-5,-3,-2,-1,0,5,8,10.",
          );
        if (feature && !["1", "2", "3", "4", "5"].includes(feature))
          error(
            pp + "/Feature",
            "Feature không hợp lệ.",
            "Chọn 1–5 hoặc bỏ thẻ để API tự suy.",
          );
        if (!ownRateText) {
          if (feature)
            warn(
              pp + "/VATRate",
              "Dòng có Feature nhưng thiếu VATRate: API dùng 0%, không kế thừa thuế hóa đơn.",
              "Gửi VATRate riêng trên từng Product để đúng nhóm thuế.",
            );
          else if (vatMode === "multi" && invoiceVat !== undefined)
            warn(
              pp + "/VATRate",
              "Mẫu nhiều thuế: dòng đang kế thừa VATRate cấp hóa đơn.",
              "Nên gửi VATRate riêng trên từng Product để thể hiện đúng thuế suất của dòng.",
            );
        }
        if ((vat ?? 0) === 0 && (rate ?? 0) > 0 && (ownRateText || feature))
          warn(
            pp + "/VATAmount",
            "API không tự tính VATAmount cho dòng này; trống hoặc 0 sẽ lưu tiền thuế bằng 0.",
            "Gửi VATAmount của dòng theo chứng từ.",
          );
        const discountPercent = number(product, "Discount", pp, false);
        if (discountPercent !== undefined && discountPercent > 100)
          error(
            pp + "/Discount",
            "Discount vượt 100%, có thể gây lỗi lưu 500.",
            "Giảm tỷ lệ chiết khấu xuống tối đa 100%.",
          );
        const quantity = number(product, "ProdQuantity", pp, false);
        const price = number(product, "ProdPrice", pp, false);
        const discount = number(product, "DiscountAmount", pp, false);
        extra(product, pp);
        if (feature === "1") {
          compare(
            pp + "/Total",
            total,
            quantity !== undefined && price !== undefined
              ? quantity * price - (discount ?? 0)
              : undefined,
            "Total lệch số lượng × đơn giá − chiết khấu",
          );
          compare(
            pp + "/Amount",
            amount,
            total !== undefined && vat !== undefined ? total + vat : undefined,
            "Amount lệch Total + VATAmount",
          );
          if (rate !== undefined && [0, 5, 8, 10].includes(rate))
            compare(
              pp + "/VATAmount",
              vat,
              total !== undefined ? (total * rate) / 100 : undefined,
              "Tiền thuế lệch đối chiếu",
            );
        }
        const effectiveFeature =
          feature || ((amount ?? 0) < 0 ? "3" : amount === 0 ? "4" : "1");
        const effectiveTotal =
          !feature && (total ?? 0) === 0 ? amount : (total ?? 0);
        const effectiveVat =
          !feature && !ownRateText && (vat ?? 0) === 0 && (invoiceVat ?? 0) > 0
            ? ((effectiveTotal ?? 0) * invoiceVat!) / 100
            : (vat ?? 0);
        if (!feature && (total ?? 0) === 0 && amount !== undefined)
          warn(
            pp + "/Total",
            "Không gửi Total hoặc Total bằng 0: API lấy Total = Amount = " +
              amount +
              ".",
            "Đối chiếu giá trị tiền hàng trước khi gửi.",
          );
        if (amount === undefined || effectiveTotal === undefined)
          canSum = false;
        if (effectiveFeature !== "2" && effectiveFeature !== "4") {
          const signed = (value: number) =>
            effectiveFeature === "3" ? -Math.abs(value) : value;
          const group = sumsByRate.get(rate) ?? { total: 0, vat: 0, amount: 0 };
          group.total += signed(effectiveTotal ?? 0);
          group.vat += signed(effectiveVat);
          group.amount += signed(amount ?? 0);
          sumsByRate.set(rate, group);
        }
      });
      if (vatMode === "single") {
        if (!invoiceVatText)
          warn(
            path + "/VATRate",
            "Mẫu một thuế nên khai VATRate cấp hóa đơn làm thuế suất chung.",
            "Bổ sung VATRate ở Invoice; các dòng không khai VATRate sẽ kế thừa giá trị này.",
          );
        if (
          invoiceVat !== undefined &&
          effectiveRates.some(
            (rate) => rate !== undefined && rate !== invoiceVat,
          )
        )
          warn(
            path + "/Products",
            "Có dòng hàng dùng thuế suất khác VATRate chung của hóa đơn.",
            "API có thể vẫn nhận nhưng không còn đúng cách tích hợp mẫu một thuế suất; đồng nhất VATRate các dòng hoặc chọn mẫu nhiều thuế.",
          );
      }
      const hasFinancialLease =
        invoiceVat === -5 || effectiveRates.includes(-5);
      const feeRates = (
        feeContainers[0] ? children(feeContainers[0], "InvoiceFee") : []
      ).flatMap((fee) =>
        [text(fee, "VATRate"), text(fee, "FeeRate")]
          .filter(Boolean)
          .map(Number),
      );
      const vat8Warning = vat8SnapshotWarning(
        options.pattern ?? "",
        text(invoice, "ArisingDate").replace(
          /^(\d{2})\/(\d{2})\/(\d{4})$/,
          "$3-$2-$1",
        ),
        [invoiceVat, ...effectiveRates, ...feeRates].filter(
          (rate): rate is number => rate !== undefined,
        ),
      );
      if (vat8Warning)
        warn(
          path + "/ArisingDate",
          vat8Warning,
          "Xác minh cấu hình công ty trước khi gửi thật; đây là cảnh báo theo snapshot, không phải kết luận từ server.",
        );
      if (
        hasFinancialLease &&
        (invoiceVat !== -5 || effectiveRates.some((rate) => rate !== -5))
      )
        error(
          path + "/VATRate",
          "Hóa đơn cho thuê tài chính không được trộn thuế suất -5 với thuế suất khác.",
          "Gửi VATRate=-5 ở hóa đơn và bảo đảm tất cả Product cùng thuế suất -5.",
        );
      const total = number(invoice, "Total", path);
      for (const group of sumsByRate.values()) {
        sumTotal += roundInvoiceMoney(
          group.total,
          text(invoice, "CurrencyUnit"),
        );
        sumVat += roundInvoiceMoney(group.vat, text(invoice, "CurrencyUnit"));
        sumAmount += roundInvoiceMoney(
          group.amount,
          text(invoice, "CurrencyUnit"),
        );
      }
      const vat = number(invoice, "VATAmount", path, false);
      const amount = number(invoice, "Amount", path);
      compare(
        path + "/Amount",
        amount,
        total !== undefined ? total + (vat ?? 0) : undefined,
        "Amount lệch Total + VATAmount",
      );
      if (
        text(invoice, "CurrencyUnit") === "VND" &&
        amount !== undefined &&
        text(invoice, "AmountInWords")
      ) {
        try {
          const words = amountInWordsVnd(amount);
          if (
            text(invoice, "AmountInWords")
              .replace(/[.\s]+$/g, "")
              .toLocaleLowerCase("vi") !== words.toLocaleLowerCase("vi")
          )
            warn(
              path + "/AmountInWords",
              "AmountInWords chưa khớp gợi ý theo Amount: " + words + ".",
              "Chỉ là gợi ý; API không kiểm tra số tiền viết bằng chữ khớp Amount.",
            );
        } catch {
          /* Values beyond the reader's supported range remain valid API numbers. */
        }
      }
      if (canSum && products.length) {
        compare(path + "/Total", total, sumTotal, "Total lệch tổng dòng hàng");
        compare(
          path + "/VATAmount",
          vat,
          sumVat,
          "VATAmount lệch tổng dòng hàng",
        );
        compare(
          path + "/Amount",
          amount,
          sumAmount,
          "Amount lệch tổng dòng hàng",
        );
      }
    });
  });
  return { issues, invoices: count, formatted: "" };
}

export function validateXmlData(
  source: string,
  options: XmlOptions,
): XmlReport {
  const fail = (message: string, suggestion: string): XmlReport => ({
    issues: [{ level: "error", path: "/", message, suggestion }],
    invoices: 0,
    formatted: "",
  });
  if (options.api && !Object.hasOwn(XML_API_PATHS, options.api))
    return fail(
      "Chưa có bộ quy tắc nghiệp vụ cho API đã chọn.",
      "Chọn API có bộ quy tắc XML tương ứng.",
    );
  if (options.profile && !["tt78", "receipt"].includes(options.profile))
    return fail(
      "Loại mẫu chưa được hỗ trợ kiểm tra.",
      "Chọn đúng loại mẫu có bộ quy tắc hoặc bổ sung tài liệu XML riêng.",
    );
  if (!source.trim())
    return fail("Chưa nhập XmlData.", "Dán XML bắt đầu bằng <Invoices>.");
  const unescapeTagSlashes = (value: string) =>
    value.replace(/\\([<>])/g, "$1");
  let input = unescapeTagSlashes(source.trim().replace(/^\uFEFF/, ""));
  let extractedFromRequest = false;
  let replacementParameters: ReplacementOptions | undefined;
  let ignoredDeleteIkey = false;
  const requestLine = /^(?:POST|PUT|PATCH|GET)\s+\S+/i.test(input);
  if (requestLine) {
    const line = input.split(/\r?\n/)[0];
    const match = /^(\S+)\s+(\S+)/.exec(line);
    try {
      const url = new URL(match![2], "https://validator.local");
      const expected = XML_API_PATHS[
        (options.api ?? "invoice") as keyof typeof XML_API_PATHS
      ].map((path) => path.toLowerCase());
      if (
        match![1].toUpperCase() !== "POST" ||
        !expected.includes(url.pathname.toLowerCase().replace(/\/$/, ""))
      )
        return fail(
          "Request không khớp API đã chọn.",
          "Dùng đúng phương thức POST và đường dẫn của API đang kiểm tra.",
        );
    } catch {
      return fail(
        "URL request không hợp lệ.",
        "Kiểm tra dòng POST và URL đầu request.",
      );
    }
  }
  if (!input.startsWith("<")) {
    let jsonText = input;
    if (requestLine) {
      const headerEnd = input.search(/\r?\n\r?\n/);
      if (headerEnd >= 0)
        jsonText = input
          .slice(headerEnd)
          .replace(/^\r?\n\r?\n/, "")
          .trim();
      else {
        const bodyStart = input.search(/\r?\n\s*\{/);
        if (bodyStart >= 0) jsonText = input.slice(bodyStart).trim();
      }
    }
    try {
      const requestBody: unknown = JSON.parse(jsonText);
      if (
        requestBody &&
        typeof requestBody === "object" &&
        !Array.isArray(requestBody) &&
        typeof (requestBody as Record<string, unknown>).XmlData === "string"
      ) {
        const payload = requestBody as Record<string, unknown>;
        if (
          options.api === "import-and-issue" &&
          payload.updateCus !== undefined &&
          typeof payload.updateCus !== "boolean"
        )
          return fail(
            "updateCus phải là boolean.",
            "Dùng true hoặc false, không đặt trong dấu ngoặc kép.",
          );
        if (
          options.api === "replace-invoice" ||
          options.api === "adjust-invoice"
        ) {
          ignoredDeleteIkey =
            payload.DeleteIkey === true && payload.CreateDocument !== true;
          for (const key of ["CreateDocument", "DeleteIkey"])
            if (payload[key] !== undefined && typeof payload[key] !== "boolean")
              return fail(
                key + " phải là boolean.",
                "Dùng true hoặc false, không đặt trong dấu ngoặc kép.",
              );
          if (
            payload.Attachment !== undefined &&
            typeof payload.Attachment !== "string"
          )
            return fail(
              "Attachment phải là chuỗi theo form sandbox.",
              "Xác minh định dạng Attachment với máy chủ nếu cần cấu trúc khác.",
            );
          if (payload.Ikey !== undefined && typeof payload.Ikey !== "string")
            return fail(
              "Ikey hóa đơn gốc phải là chuỗi.",
              "Sửa Ikey trong JSON request.",
            );
          const related = String(payload.Ikey ?? "").trim()
            ? undefined
            : payload.RelatedInvoice;
          if (
            related !== undefined &&
            (!related || typeof related !== "object" || Array.isArray(related))
          )
            return fail(
              "RelatedInvoice phải là đối tượng.",
              "Điền thông tin hóa đơn gốc ngoài hệ thống.",
            );
          const r = (related ?? {}) as Record<string, unknown>;
          for (const key of ["Pattern", "Serial", "ArisingDate"])
            if (r[key] !== undefined && typeof r[key] !== "string")
              return fail(
                "RelatedInvoice." + key + " phải là chuỗi.",
                "Sửa kiểu dữ liệu của trường.",
              );
          for (const key of ["No", "RelatedType"])
            if (
              related &&
              (typeof r[key] !== "number" || !Number.isInteger(r[key]))
            )
              return fail(
                "RelatedInvoice." + key + " phải là số nguyên JSON.",
                "Không đặt số nguyên trong dấu ngoặc kép.",
              );
          replacementParameters = {
            ...initialReplacement,
            reasonCode: "",
            originalIkey: String(payload.Ikey ?? ""),
            external: !String(payload.Ikey ?? "").trim() && !!related,
            originalDate: options.originalDate ?? "",
            related: {
              pattern: String(r.Pattern ?? ""),
              serial: String(r.Serial ?? ""),
              no: String(r.No ?? ""),
              date: String(r.ArisingDate ?? "").replace(
                /^(\d{2})\/(\d{2})\/(\d{4})$/,
                "$3-$2-$1",
              ),
              type: String(r.RelatedType ?? ""),
            },
          };
        }
        if (
          payload.Pattern !== undefined &&
          typeof payload.Pattern !== "string"
        )
          return fail(
            "Pattern phải là chuỗi.",
            "Sửa Pattern trong JSON request.",
          );
        if (payload.Serial !== undefined && typeof payload.Serial !== "string")
          return fail(
            "Serial phải là chuỗi.",
            "Sửa Serial trong JSON request.",
          );
        if (
          payload.Convert !== undefined &&
          ![0, 1].includes(payload.Convert as number)
        )
          return fail(
            "Convert chỉ nhận số 0 hoặc 1.",
            "Sửa Convert trong JSON request.",
          );
        options = {
          ...options,
          pattern:
            typeof payload.Pattern === "string"
              ? payload.Pattern
              : options.pattern,
          serial:
            typeof payload.Serial === "string"
              ? payload.Serial
              : options.serial,
        };
        input = unescapeTagSlashes(
          (requestBody as { XmlData: string }).XmlData.trim(),
        );
        extractedFromRequest = true;
      }
    } catch {
      /* Keep malformed JSON/request text for a useful format error below. */
    }
    if (!input.startsWith("<")) {
      return fail(
        "Không tìm thấy XML bắt đầu bằng < hoặc trường XmlData trong request JSON.",
        "Dán XML thuần, JSON có trường XmlData, hoặc toàn bộ request HTTP gồm POST, headers và JSON body.",
      );
    }
  }
  if (new TextEncoder().encode(input).length > 2 * 1024 * 1024)
    return fail(
      "XML vượt giới hạn kiểm tra 2 MB.",
      "Chia thành các phần nhỏ hơn.",
    );
  if (/<!DOCTYPE|<!ENTITY/i.test(input))
    return fail(
      "Không hỗ trợ DOCTYPE/ENTITY.",
      "Dùng XML hóa đơn thuần, không khai báo thực thể ngoài.",
    );
  const document = new DOMParser().parseFromString(input, "application/xml");
  const parseError = document.querySelector("parsererror");
  if (parseError)
    return fail(
      "XML sai cú pháp: " + (parseError.textContent || "").slice(0, 1000),
      "Sửa thẻ đóng/mở, ký tự & hoặc CDATA ở vị trí trình phân tích thông báo.",
    );
  const report = validateXmlDocument(document, options);
  if (
    options.api === "import-and-issue" &&
    document.documentElement.tagName === "Invoices"
  )
    report.issues.push({
      level: "warning",
      path: "/Server",
      message:
        "Bộ kiểm tra XML chưa xác minh HSM, ApprovalMode, quyền, trạng thái Ikey, dải và quy tắc ngày ký.",
      suggestion:
        "Chỉ phản hồi thật của máy chủ xác nhận được các điều kiện này.",
    });
  if (
    (options.api === "replace-invoice" || options.api === "adjust-invoice") &&
    ["ReplaceInv", "AdjustInv"].includes(document.documentElement.tagName)
  ) {
    const rootName =
      options.api === "adjust-invoice" ? "AdjustInv" : "ReplaceInv";
    const root = document.documentElement;
    const invNo = text(root, "InvNo"),
      newIkey = text(root, "Ikey") || text(root, "key");
    if (replacementParameters) {
      replacementParameters.invNo = invNo;
      report.issues.unshift(
        ...replacementParameterIssues(replacementParameters, newIkey)
          .filter((issue) => issue.field !== "invNo")
          .map((issue) => ({
            level: "error" as const,
            path:
              issue.field === "ikey"
                ? "/" + rootName + "/Ikey"
                : "/Request/" + issue.field,
            message: issue.message,
            suggestion: "Sửa thông tin hóa đơn gốc trong JSON request.",
          })),
      );
      if (
        replacementParameters.originalIkey.trim() ||
        replacementParameters.external
      )
        report.issues = report.issues.filter(
          (issue) =>
            !(
              issue.path === "/Request" &&
              issue.message.startsWith("XML không xác minh được")
            ),
        );
    }
    const context = replacementParameters ?? {
      ...initialReplacement,
      invNo,
      originalDate: options.originalDate ?? "",
    };
    if (ignoredDeleteIkey)
      report.issues.push({
        level: "warning",
        path: "/Request/DeleteIkey",
        message: "DeleteIkey không có tác dụng khi CreateDocument chưa bật.",
        suggestion:
          "Bỏ DeleteIkey khỏi body hoặc bật CreateDocument nếu đúng nghiệp vụ.",
      });
    const originalDate = context.external
      ? context.related.date
      : context.originalDate;
    const iso = (value: string) =>
      value.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");
    report.issues.push(
      ...replacementDateIssues(iso(text(root, "ArisingDate")), context).map(
        (issue) => ({
          level: "error" as const,
          path:
            "/" +
            rootName +
            "/" +
            (issue.field === "date" ? "ArisingDate" : "InvNo"),
          message: issue.message,
          suggestion:
            "Có InvNo: số và ngày hóa đơn mới không được nhỏ hơn số/ngày hóa đơn gốc.",
        }),
      ),
    );
    const rates = [
      text(root, "VATRate"),
      ...Array.from(
        root.querySelectorAll(
          "Products > Product > VATRate, InvoiceFees > InvoiceFee > VATRate, InvoiceFees > InvoiceFee > FeeRate",
        ),
      ).map((node) => node.textContent ?? ""),
    ]
      .filter(Boolean)
      .map(Number);
    if (rates.includes(8)) {
      const warning = originalDate
        ? vat8SnapshotWarning(options.pattern ?? "", originalDate, rates)
        : "Chưa có ngày hóa đơn gốc để đối chiếu thuế 8%. Ngày tạo hóa đơn thay thế không được dùng thay ngày gốc.";
      if (warning)
        report.issues.push({
          level: "warning",
          path: context.external
            ? "/Request/RelatedInvoice/ArisingDate"
            : "/Context/OrigDate",
          message: warning,
          suggestion:
            "Nhập ngày hóa đơn gốc hoặc dán JSON có RelatedInvoice; CheckVAT8/SkipVat8 thực tế vẫn do máy chủ xác minh.",
        });
    }
    if (
      context.originalDate &&
      !context.external &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(context.originalDate) ||
        !Number.isFinite(Date.parse(context.originalDate)) ||
        new Date(context.originalDate).toISOString().slice(0, 10) !==
          context.originalDate)
    )
      report.issues.push({
        level: "error",
        path: "/Context/OrigDate",
        message: "Ngày hóa đơn gốc không hợp lệ.",
        suggestion:
          "Chọn ngày hợp lệ; OrigDate chỉ dùng đối chiếu tại sandbox, không gửi trong body.",
      });
    report.issues.push({
      level: "warning",
      path: "/Server",
      message:
        "Bộ kiểm tra XML chưa xác minh HSM, quyền, ApprovalMode, chứng thư, dải, trạng thái gốc/CQT và cấu hình ngày ký.",
      suggestion:
        "Chỉ response thật từ máy chủ xác nhận được các điều kiện này.",
    });
  }
  return { ...report, normalizedXml: input, extractedFromRequest };
}
