"use client";

import { InvoiceGrossSummary } from "./invoice-gross-summary";

import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  CircleHelp,
  MapPin,
  Plus,
  Trash2,
  UserRound,
} from "lucide-react";
import {
  calculateInvoice,
  calculateProduct,
  initialInvoice,
  VAT_RATES,
  FEATURES,
  type InvoiceInput,
} from "@/lib/softdreams/invoice";
import { amountInWordsVnd } from "@/lib/softdreams/amount-in-words";
import { SpecialExtraFields } from "./special-extra-fields";
import { DateInput } from "./date-input";
import { StyledSelect } from "./styled-select";
import type { XmlSelection } from "@/lib/softdreams/xml-selection";
import { invoiceFieldExplanation } from "@/lib/softdreams/invoice-field-explanation";
import { IMPORT_FIELD_HELP } from "@/lib/softdreams/import-field-help";
import { invoiceAmountStatus } from "@/lib/softdreams/invoice-amount-status";
import {
  VIETNAM_COMMUNES,
  VIETNAM_PROVINCES,
} from "@/lib/softdreams/vietnam-admin-units";
import {
  multiVatLineTotals,
  recalculateMultiVatProduct,
  roundInvoiceMoney,
} from "@/lib/softdreams/multi-vat";
import {
  changeInvoiceVat,
  effectiveVatProduct,
  syncProductTotals,
  syncVatForm,
  withAutomaticWords,
} from "@/lib/softdreams/vat-form";
import { htmlFormWarnings } from "@/lib/softdreams/html-invoice";
import { requiresListAttachment } from "@/lib/softdreams/list-attachment";
import { GROSS_XML_TAGS } from "@/lib/softdreams/invoice-gross";
import { adjustmentType } from "@/lib/softdreams/adjustment-invoice";

type Issue = { field: string; message: string };
const PAYMENT_METHODS = [
  "Tiền mặt",
  "Chuyển khoản",
  "Tiền mặt/Chuyển khoản",
  "Đối trừ công nợ",
  "Không thu tiền",
];
type InvoiceTextKey = {
  [K in keyof InvoiceInput]-?: InvoiceInput[K] extends string ? K : never;
}[keyof InvoiceInput];
const currencies = [
  "VND – đồng",
  "USD – đô la Mỹ",
  "EUR – Euro",
  "JPY – Yên",
  "GBP – bảng Anh",
  "SGD – đô la Sing",
  "MYR – đô la Malaysia",
  "HKD – đô la Hồng Kông",
  "KRW – Won",
  "AUD – đô la Úc",
  "NOK – đô la Na-uy",
];

export function ImportInvoiceForm({
  value,
  onChange,
  issues,
  explanation,
  onCloseExplanation,
  mode,
  warnings: customWarnings,
  rootTag = "Invoice",
}: {
  value: InvoiceInput;
  onChange: (value: InvoiceInput) => void;
  issues: Issue[];
  explanation: XmlSelection | null;
  onCloseExplanation: () => void;
  mode: "single" | "multi";
  warnings?: Issue[];
  rootTag?: "Invoice" | "ReplaceInv" | "AdjustInv";
}) {
  const [requiredOnly, setRequiredOnly] = useState(false);
  const [customPayment, setCustomPayment] = useState(
    !PAYMENT_METHODS.includes(value.payment),
  );
  const [wordError, setWordError] = useState("");
  const [wordsEdited, setWordsEdited] = useState(value.amountInWordsEdited);
  const warnings = customWarnings ?? htmlFormWarnings(value, mode);
  const totals = calculateInvoice(value);
  const grossTags =
    mode === "single" ? GROSS_XML_TAGS[value.vatRate] : undefined;
  const multiLineTotals = multiVatLineTotals(value);
  const multiTotalsMismatch =
    mode === "multi" &&
    [
      Number(value.totalOverride || multiLineTotals.total) !==
        multiLineTotals.total,
      Number(value.vatAmountOverride || multiLineTotals.vat) !==
        multiLineTotals.vat,
      Number(value.amountOverride || multiLineTotals.amount) !==
        multiLineTotals.amount,
    ].some(Boolean);
  const amountStatus = invoiceAmountStatus(value);
  const needsListAttachment = requiresListAttachment(value);
  const adjusting = rootTag === "AdjustInv";
  const car = value.specialInvoice === "1";
  const specialGoods = value.specialInvoice !== "0";
  const showBuyer =
    value.showExtraBuyer ||
    car ||
    !!value.identification ||
    !!value.phone ||
    (specialGoods &&
      (!!value.provinceCode ||
        !!value.provinceName ||
        !!value.communeCode ||
        !!value.communeName));
  const communeOptions = VIETNAM_COMMUNES[value.provinceCode] ?? [];
  const showLocation =
    value.showBusinessLocation ||
    !!value.locationCode ||
    !!value.locationName ||
    !!value.locationAddress;
  const needsBuyerDetails = value.profile !== "receipt" && (!!value.tax || car);
  const selectedExplanation = explanation
    ? invoiceFieldExplanation(value, explanation, mode)
    : null;
  const format = (next: string | number) =>
    typeof next === "number"
      ? Number.isFinite(next)
        ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 }).format(
            next,
          )
        : "—"
      : next || "(chưa nhập)";
  const update = <K extends keyof InvoiceInput>(
    key: K,
    next: InvoiceInput[K],
  ) => {
    const changed = { ...value, [key]: next };
    onChange(key === "amountOverride" ? withAutomaticWords(changed) : changed);
  };
  const commitMultiProducts = (products: InvoiceInput["products"]) => {
    onChange(
      syncProductTotals(
        { ...value, amountInWordsEdited: wordsEdited },
        products,
      ),
    );
  };
  const productUpdate = (
    index: number,
    change: Partial<InvoiceInput["products"][number]>,
    recalculate = false,
  ) => {
    const products = value.products.map((row, i) => {
      if (i !== index) return row;
      const changed = { ...row, ...change };
      return recalculate
        ? recalculateMultiVatProduct(changed, value.currency)
        : changed;
    });
    const moneyChanged = Object.keys(change).some((key) =>
      [
        "totalOverride",
        "vatAmountOverride",
        "amountOverride",
        "vat",
        "vatRateOther",
        "quantity",
        "price",
        "discountAmount",
        "feature",
      ].includes(key),
    );
    if (moneyChanged) commitMultiProducts(products);
    else update("products", products);
  };
  function field(
    key: string,
    tag: string,
    label: string,
    required: boolean,
    help: string,
    control: ReactNode,
    _optional = false,
    index?: number,
  ) {
    const messages = issues.filter((issue) => issue.field === key);
    const grossTag = index === undefined && grossTags
      ? ({ Total: grossTags[0], VATAmount: grossTags[1], Amount: grossTags[2] } as Record<string, string>)[tag]
      : undefined;
    const displayTag = grossTag ?? tag;
    const selected =
      (explanation?.tag === tag || explanation?.tag === displayTag) &&
      explanation.scope === (index === undefined ? "invoice" : "product") &&
      explanation.index === index;
    const buyerChoice =
      index === undefined &&
      value.profile !== "receipt" &&
      ["CusName", "Buyer"].includes(tag);
    if (
      requiredOnly &&
      !required &&
      !buyerChoice &&
      !messages.length &&
      !selected
    )
      return null;
    const helpId = `import-help-${encodeURIComponent(key)}`;
    const reference =
      IMPORT_FIELD_HELP[`${index === undefined ? "" : "P."}${tag}`];
    const max = (
      {
        PaymentMethod: 50,
        CurrencyUnit: 3,
        AmountInWords: 255,
        CusName: 400,
        Buyer: 100,
        CusAddress: 400,
        ProdName: 500,
        Code: 50,
        ProdUnit: 50,
      } as Record<string, number>
    )[tag];
    const raw =
      index === undefined
        ? Reflect.get(value, key)
        : Reflect.get(value.products[index], key.split(".").pop() ?? "");
    const summary = max
      ? `Tối đa ${max} ký tự.`
      : help.split(/\.\s+/)[0].replace(/\.$/, "") + ".";
    return (
      <label
        key={key}
        id={`invoice-field-${encodeURIComponent(key)}`}
        className="field"
        data-request-selected={selected || undefined}
        data-invalid={messages.length > 0 || undefined}
        data-xml-tag={displayTag}
        data-xml-source-tag={grossTag ? tag : undefined}
        data-xml-scope={index === undefined ? "invoice" : "product"}
        data-xml-index={index}
      >
        <span>
          <span className="field-label-text">
            <span>{label}</span>
            <code>{displayTag}</code>
          </span>
          <span className="field-label-suffix">
            {required && <b className="required-star">*</b>}
            <span
              className="import-help-anchor"
              tabIndex={0}
              aria-label={`Giải thích ${displayTag}`}
            >
              <CircleHelp size={16} />
              <span id={helpId} className="import-field-help" role="tooltip">
                <strong>{label}</strong>
                <span>{help}</span>
                {reference?.error && (
                  <span className="import-help-error">
                    <strong>Lỗi thường gặp:</strong> {reference.error}
                  </span>
                )}
              </span>
            </span>
          </span>
        </span>
        {control}
        <small className="import-input-rule">
          <span>{summary}</span>
          {max && typeof raw === "string" ? (
            <span className="import-character-count">
              {raw.length}/{max}
            </span>
          ) : null}
        </small>
        {messages.length > 0 && (
          <div className="field-validation-messages">
            {messages.map((message, i) => (
              <small className="field-validation-message" key={i}>
                {message.message}
              </small>
            ))}
          </div>
        )}
      </label>
    );
  }
  const input = (key: InvoiceTextKey, maxLength?: number) => (
    <input
      value={value[key]}
      maxLength={maxLength}
      onChange={(event) => update(key, event.target.value)}
    />
  );
  return (
    <div className="import-content-form">
      {selectedExplanation && (
        <aside className="import-formula" role="status">
          <button
            type="button"
            className="subtle-button"
            aria-label="Đóng giải thích"
            onClick={onCloseExplanation}
          >
            ×
          </button>
          <strong>
            {selectedExplanation.field} · {selectedExplanation.where}
          </strong>
          <p className="import-formula-expression">
            {selectedExplanation.formula}
          </p>
          <p>
            Đang nhập: <b>{format(selectedExplanation.actual)}</b>
            {selectedExplanation.expected !== undefined && (
              <>
                {" "}
                · Đối chiếu: <b>{format(selectedExplanation.expected)}</b>
              </>
            )}
          </p>
          {selectedExplanation.matches !== undefined && (
            <p
              className={
                selectedExplanation.matches
                  ? "formula-matches"
                  : "formula-differs"
              }
            >
              {selectedExplanation.matches
                ? "Khớp công thức gợi ý"
                : "Lệch so với công thức gợi ý · kiểm tra lại chứng từ"}
            </p>
          )}
          <p>{selectedExplanation.note}</p>
        </aside>
      )}
      <div className="import-section-heading">
        <h3>
          {rootTag === "ReplaceInv"
            ? "Hóa đơn thay thế"
            : rootTag === "AdjustInv"
              ? "Hóa đơn điều chỉnh"
              : "Hóa đơn"}{" "}
          (<code>&lt;{rootTag}&gt;</code>)
        </h3>
      </div>
      {warnings.length > 0 && (
        <aside className="vat-form-warnings" role="status">
          <strong>Cảnh báo đối chiếu · vẫn có thể gửi API</strong>
          <ul>
            {warnings.map((warning, index) => (
              <li key={index}>{warning.message}</li>
            ))}
          </ul>
        </aside>
      )}
      {mode === "multi" && (
        <label className="import-inline-check">
          <input
            type="checkbox"
            checked={value.sendDefaultVatRate}
            onChange={(event) =>
              update("sendDefaultVatRate", event.target.checked)
            }
          />
          Gửi VATRate mặc định ở cấp hóa đơn (tùy chọn; dòng không Feature có
          thể kế thừa)
        </label>
      )}
      <label className="import-inline-check">
        <input
          type="checkbox"
          checked={requiredOnly}
          onChange={(event) => setRequiredOnly(event.target.checked)}
        />
        Chỉ hiện các trường bắt buộc (ẩn ô tùy chọn cho gọn)
      </label>
      <div className="form-grid import-invoice-grid">
        <h4 className="import-field-group-title">
          Thông tin định danh &amp; thanh toán
        </h4>
        {field(
          "ikey",
          "Ikey",
          rootTag === "ReplaceInv" ? "Ikey hóa đơn thay thế mới" : rootTag === "AdjustInv" ? "Ikey hóa đơn điều chỉnh mới" : "Khóa tích hợp",
          true,
          rootTag === "Invoice" ? "Khóa duy nhất của mỗi hóa đơn. Không trùng với hóa đơn khác trong gói hoặc hóa đơn đã có trên Softdreams." : "Ikey riêng của hóa đơn mới, phải khác Ikey của hóa đơn gốc ở phần phía trên.",
          input("ikey"),
        )}
        {field(
          "payment",
          "PaymentMethod",
          "Hình thức thanh toán",
          true,
          "API nhận chuỗi chữ, bắt buộc và tối đa 50 ký tự.",
          <>
            <StyledSelect
              value={customPayment ? "__other__" : value.payment}
              onChange={(payment) => {
                setCustomPayment(payment === "__other__");
                update("payment", payment === "__other__" ? "" : payment);
              }}
              options={[
                ...PAYMENT_METHODS.map((label) => ({ value: label, label })),
                { value: "__other__", label: "Khác · nhập trực tiếp" },
              ]}
            />
            {customPayment && (
              <input
                aria-label="Hình thức thanh toán khác"
                maxLength={50}
                value={value.payment}
                onChange={(event) => update("payment", event.target.value)}
              />
            )}
          </>,
        )}
        <h4 className="import-field-group-title">Thông tin người mua</h4>
        {field(
          "customer",
          "CusName",
          `Tên đơn vị mua${value.profile !== "receipt" && !value.tax && !car ? " (điền 1 trong 2)" : ""}`,
          needsBuyerDetails,
          "Ít nhất một trong CusName/Buyer phải có giá trị với mẫu TT78. Có mã số thuế thì CusName và CusAddress bắt buộc.",
          input("customer", 400),
        )}
        {field(
          "buyer",
          "Buyer",
          "Tên người mua hàng (điền 1 trong 2)",
          false,
          "Khách lẻ có thể chỉ điền Buyer; tối đa 100 ký tự. Không để trống đồng thời Buyer và CusName.",
          input("buyer", 100),
        )}
        {field(
          "tax",
          "CusTaxCode",
          "Mã số thuế người mua",
          car,
          "10 số hoặc 12 số; khoảng trắng được loại bỏ khi gửi.",
          input("tax"),
          true,
        )}
        {field(
          "address",
          "CusAddress",
          "Địa chỉ người mua",
          needsBuyerDetails,
          "Bắt buộc khi có mã số thuế hoặc dải mua bán xe với mẫu TT78. Tối đa 400 ký tự.",
          input("address", 400),
          true,
        )}
        {value.profile !== "receipt" && (
          <p className="import-full-note">
            Cần điền ít nhất một trong CusName hoặc Buyer: khách lẻ điền Buyer,
            khách là đơn vị điền CusName. Có CusTaxCode thì bắt buộc cả CusName
            và CusAddress.
          </p>
        )}
        <h4 className="import-field-group-title">Thời gian &amp; tiền tệ</h4>
        {field(
          "date",
          "ArisingDate",
          adjusting ? "Ngày phát sinh" : "Ngày phát sinh (trống = hôm nay)",
          true,
          adjusting
            ? "Bắt buộc trong form điều chỉnh. XML dùng dd/MM/yyyy; năm phải khớp Pattern."
            : "XML dùng dd/MM/yyyy; Năm phải khớp Pattern. Trống: API lấy ngày hiện tại.",
          <DateInput
            value={value.date}
            onChange={(event) => update("date", event.target.value)}
          />,
          true,
        )}
        {field(
          "currency",
          "CurrencyUnit",
          "Đơn vị tiền tệ",
          value.profile !== "receipt",
          "VND làm tròn đến đồng; ngoại tệ làm tròn 2 chữ số thập phân.",
          <StyledSelect
            value={value.currency}
            onChange={(currency) => {
              const products = value.products.map((product) =>
                recalculateMultiVatProduct(product, currency),
              );
              onChange(syncVatForm({ ...value, currency }, mode, products));
            }}
            options={currencies.map((label) => ({
              value: label.slice(0, 3),
              label,
            }))}
          />,
        )}
        {(value.currency !== "VND" ||
          value.exchangeRate ||
          issues.some((issue) => issue.field === "exchangeRate")) &&
          field(
            "exchangeRate",
            "ExchangeRate",
            "Tỷ giá so với VND",
            false,
            "Nhập tỷ giá trực tiếp theo chứng từ. Form không tự quy đổi toàn bộ số tiền khi thay đổi tỷ giá.",
            input("exchangeRate"),
            true,
          )}
      </div>
      <section className="import-products" id="invoice-field-products">
        <h3>
          Sản phẩm (<code>&lt;Product&gt;</code>)
        </h3>
        {value.products.map((product, index) => {
          const amounts = calculateProduct(
            effectiveVatProduct(value, product, mode),
            value.currency,
          );
          const prefix = `products[${index}]`;
          return (
            <section className="import-product" key={index}>
              <div className="import-section-heading">
                <h4>Sản phẩm {index + 1}</h4>
                <button
                  type="button"
                  className="subtle-button"
                  disabled={value.products.length === 1}
                  aria-label={`Xóa sản phẩm ${index + 1}`}
                  onClick={() => {
                    const products = value.products.filter(
                      (_, i) => i !== index,
                    );
                    commitMultiProducts(products);
                  }}
                >
                  <Trash2 size={14} />
                  Xóa
                </button>
              </div>
              <div className="form-grid">
                {field(
                  `${prefix}.no`,
                  "No",
                  "Số thứ tự",
                  false,
                  "Tự đánh số liên tục từ 1 theo vị trí dòng; thêm/xóa sản phẩm sẽ đánh lại số.",
                  <input value={index + 1} readOnly />,
                  true,
                  index,
                )}
                {field(
                  `${prefix}.feature`,
                  "Feature",
                  "Loại sản phẩm",
                  true,
                  adjusting
                    ? "Bắt buộc chọn loại dòng trong form điều chỉnh: 1 hàng hóa; 2 khuyến mại; 3 chiết khấu; 4 ghi chú; 5 hàng hóa đặc trưng."
                    : "1 hàng hóa; 2 khuyến mại; 3 chiết khấu; 4 ghi chú; 5 hàng hóa đặc trưng. Không gửi Feature: API tự suy loại dòng từ Amount.",
                  <StyledSelect
                    value={product.feature}
                    onChange={(feature) =>
                      productUpdate(index, {
                        feature,
                        ...(feature !== "5" ? { extra: "" } : {}),
                      })
                    }
                    options={[
                      ...(adjusting
                        ? []
                        : [
                            {
                              value: "",
                              label: "Không gửi · API tự suy loại dòng",
                            },
                          ]),
                      ...FEATURES.map(([feature, label]) => ({
                        value: feature,
                        label: `${feature} · ${label}`,
                      })),
                    ]}
                  />,
                  true,
                  index,
                )}
                {field(
                  `${prefix}.name`,
                  "ProdName",
                  "Tên sản phẩm",
                  true,
                  "Tên hàng hóa/dịch vụ, tối đa 500 ký tự.",
                  <input
                    value={product.name}
                    maxLength={500}
                    onChange={(event) =>
                      productUpdate(index, { name: event.target.value })
                    }
                  />,
                  false,
                  index,
                )}
                {field(
                  `${prefix}.code`,
                  "Code",
                  "Mã hàng hóa",
                  false,
                  "Không bắt buộc, tối đa 50 ký tự.",
                  <input
                    value={product.code}
                    maxLength={50}
                    onChange={(event) =>
                      productUpdate(index, { code: event.target.value })
                    }
                  />,
                  true,
                  index,
                )}
                {field(
                  `${prefix}.unit`,
                  "ProdUnit",
                  "Đơn vị tính",
                  false,
                  "Không bắt buộc, tối đa 50 ký tự.",
                  <input
                    value={product.unit}
                    maxLength={50}
                    onChange={(event) =>
                      productUpdate(index, { unit: event.target.value })
                    }
                  />,
                  true,
                  index,
                )}
                {field(
                  `${prefix}.quantity`,
                  "ProdQuantity",
                  "Số lượng",
                  false,
                  "Gợi ý thành tiền = số lượng × đơn giá − tiền chiết khấu. Có thể nhập Total riêng.",
                  <input
                    type="number"
                    step="any"
                    value={product.quantity}
                    onChange={(event) =>
                      productUpdate(
                        index,
                        {
                          quantity: Number(event.target.value),
                          totalOverride: "",
                        },
                        true,
                      )
                    }
                  />,
                  true,
                  index,
                )}
                {field(
                  `${prefix}.price`,
                  "ProdPrice",
                  "Đơn giá",
                  false,
                  "Đổi đơn giá sẽ tính lại gợi ý thành tiền, thuế và tổng.",
                  <input
                    type="number"
                    step="any"
                    value={product.price}
                    onChange={(event) =>
                      productUpdate(
                        index,
                        {
                          price: Number(event.target.value),
                          totalOverride: "",
                        },
                        true,
                      )
                    }
                  />,
                  true,
                  index,
                )}
                {field(
                  `${prefix}.discount`,
                  "Discount",
                  "Chiết khấu (%)",
                  false,
                  "Tối đa 100%. Tỷ lệ và tiền chiết khấu là hai trường riêng; không tự áp trùng.",
                  <input
                    type="number"
                    step="any"
                    max="100"
                    value={product.discount}
                    onChange={(event) =>
                      productUpdate(index, {
                        discount: Number(event.target.value),
                      })
                    }
                  />,
                  true,
                  index,
                )}
                {field(
                  `${prefix}.discountAmount`,
                  "DiscountAmount",
                  "Tiền chiết khấu",
                  false,
                  "Trừ một lần khi gợi ý Total từ số lượng và đơn giá.",
                  <input
                    type="number"
                    step="any"
                    value={product.discountAmount}
                    onChange={(event) =>
                      productUpdate(
                        index,
                        {
                          discountAmount: Number(event.target.value),
                          totalOverride: "",
                        },
                        true,
                      )
                    }
                  />,
                  true,
                  index,
                )}
                {field(
                  `${prefix}.totalOverride`,
                  "Total",
                  "Thành tiền (chưa thuế)",
                  false,
                  "Thành tiền của dòng trước thuế; khi sửa sẽ tính lại thuế và tổng tiền.",
                  <input
                    type="number"
                    step="any"
                    value={
                      product.totalOverride === ""
                        ? amounts.total
                        : product.totalOverride
                    }
                    onChange={(event) =>
                      productUpdate(
                        index,
                        { totalOverride: event.target.value },
                        true,
                      )
                    }
                  />,
                  false,
                  index,
                )}
                {(mode === "multi" || !!product.feature) &&
                  field(
                    `${prefix}.vat`,
                    "VATRate",
                    "Thuế suất dòng",
                    true,
                    "Bắt buộc khai riêng cho từng Product. Đổi thuế suất sẽ tính lại VATAmount, Amount và tổng hóa đơn.",
                    <StyledSelect
                      value={product.vat}
                      onChange={(next) => {
                        const changed = {
                          ...product,
                          vat: Number(next),
                          ...(Number(next) !== -3 ? { vatRateOther: "" } : {}),
                        };
                        const recalculated = recalculateMultiVatProduct(
                          changed,
                          value.currency,
                          true,
                        );
                        productUpdate(index, recalculated);
                      }}
                      options={VAT_RATES.map(([rate, label]) => ({
                        value: rate,
                        label: `${rate} · ${label}`,
                      }))}
                    />,
                    false,
                    index,
                  )}
                {(mode === "multi" || !!product.feature) &&
                  product.vat === -3 &&
                  field(
                    `${prefix}.vatRateOther`,
                    "VATRateOther",
                    "Thuế suất khác (%)",
                    true,
                    "Bắt buộc khi VATRate dòng là -3; từ 0 đến 99.99.",
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="99.99"
                      value={product.vatRateOther}
                      onChange={(event) =>
                        productUpdate(
                          index,
                          { vatRateOther: event.target.value },
                          true,
                        )
                      }
                    />,
                    false,
                    index,
                  )}
                {mode === "multi" && (
                  <>
                    {field(
                      `${prefix}.vatAmountOverride`,
                      "VATAmount",
                      mode === "multi"
                        ? "Tiền thuế dòng (nên gửi)"
                        : "Tiền thuế dòng",
                      mode === "multi",
                      "API không tự tính VATAmount khi dòng có VATRate riêng; thiếu thẻ này hệ thống có thể lưu thuế dòng bằng 0.",
                      <input
                        type="number"
                        step="any"
                        value={
                          product.vatAmountOverride === ""
                            ? amounts.vatAmount
                            : product.vatAmountOverride
                        }
                        onChange={(event) => {
                          const vatAmountOverride = event.target.value;
                          const total = Number(
                            product.totalOverride === ""
                              ? amounts.total
                              : product.totalOverride,
                          );
                          productUpdate(index, {
                            vatAmountOverride,
                            amountOverride:
                              vatAmountOverride === ""
                                ? ""
                                : String(
                                    roundInvoiceMoney(
                                      total + Number(vatAmountOverride),
                                      value.currency,
                                    ),
                                  ),
                          });
                        }}
                      />,
                      true,
                      index,
                    )}
                    {field(
                      `${prefix}.amountOverride`,
                      "Amount",
                      "Cộng (đã thuế)",
                      true,
                      "Gợi ý: Total + VATAmount. XSD yêu cầu Amount là số không rỗng.",
                      <input
                        type="number"
                        step="any"
                        value={
                          product.amountOverride === ""
                            ? amounts.amount
                            : product.amountOverride
                        }
                        onChange={(event) =>
                          productUpdate(index, {
                            amountOverride: event.target.value,
                          })
                        }
                      />,
                      false,
                      index,
                    )}
                  </>
                )}
              </div>

              {product.feature === "5" && value.specialInvoice !== "0" && (
                <div
                  id={`invoice-field-${encodeURIComponent(`${prefix}.extra`)}`}
                  className="product-special-extra"
                  data-xml-tag="Extra"
                  data-xml-scope="product"
                  data-xml-index={index}
                >
                  <strong>
                    Extra · Thông tin hàng hóa đặc trưng
                    <b className="required-star">*</b>
                  </strong>
                  <SpecialExtraFields
                    reference
                    fieldPrefix={`${prefix}.extra`}
                    issues={issues}
                    type={value.specialInvoice}
                    value={product.extra}
                    onChange={(extra) => productUpdate(index, { extra })}
                  />
                </div>
              )}
            </section>
          );
        })}
        <button
          type="button"
          className="subtle-button"
          onClick={() => {
            const products = [
              ...value.products,
              {
                ...initialInvoice.products[0],
                code: "",
                name: "",
                feature: value.specialInvoice === "0" ? "1" : "5",
                quantity: 1,
                price: 0,
                vat:
                  mode === "multi"
                    ? (value.products[0]?.vat ?? value.vatRate)
                    : value.vatRate,
                vatRateOther: value.vatRateOther,
                totalOverride: "",
                vatAmountOverride: "",
                amountOverride: "",
                extra: "",
              },
            ];
            commitMultiProducts(products);
          }}
        >
          <Plus size={14} />
          Thêm sản phẩm
        </button>
      </section>

      <div className="form-grid import-invoice-grid">
        <h4 className="import-field-group-title">Thuế &amp; tổng thanh toán</h4>
        {field(
          "totalOverride",
          "Total",
          "Tổng tiền trước thuế",
          true,
          grossTags
            ? `${grossTags[0]} = Total cấp hóa đơn;`
            : "Gợi ý: tổng Total của các dòng hàng, có xét Feature. Có thể nhập riêng theo chứng từ.",
          <input
            type="number"
            step="any"
            value={
              value.totalOverride === "" ? totals.subtotal : value.totalOverride
            }
            onChange={(event) => update("totalOverride", event.target.value)}
          />,
        )}
        {field(
          "vatAmountOverride",
          "VATAmount",
          "Tổng tiền thuế GTGT",
          false,
          grossTags
            ? `${grossTags[1]} = ${value.vatRate === 0 ? "0 với thuế suất 0%" : "VATAmount cấp hóa đơn"};`
            : "Gợi ý: tổng VATAmount của các dòng. Có thể nhập riêng; không giả định API tự sửa mọi phép tính.",
          <input
            type="number"
            step="any"
            value={
              value.vatAmountOverride === ""
                ? totals.calculatedVat
                : value.vatAmountOverride
            }
            onChange={(event) =>
              update("vatAmountOverride", event.target.value)
            }
          />,
          true,
        )}
        {(mode === "single" || value.sendDefaultVatRate) &&
          field(
            "vatRate",
            "VATRate",
            mode === "single"
              ? "Thuế suất hóa đơn"
              : "Thuế suất mặc định (tùy chọn)",
            mode === "single",
            grossTags
              ? `Bộ Gross theo thuế suất đã chọn: ${grossTags.join(" / ")}. Dòng không Feature kế thừa VATRate của hóa đơn.`
              : "Dòng không Feature và không gửi VATRate kế thừa mức này. Dòng có Feature cần khai thuế riêng. Đổi thuế ở mẫu một thuế sẽ tính lại dòng và tổng.",
            <>
              <StyledSelect
                value={value.vatRate}
                onChange={(next) =>
                  mode === "single"
                    ? onChange(changeInvoiceVat(value, Number(next)))
                    : update("vatRate", Number(next))
                }
                options={VAT_RATES.map(([rate, label]) => ({
                  value: rate,
                  label: `${rate} · ${label}`,
                }))}
              />
              <small>
                {grossTags
                  ? `Bộ Gross: ${grossTags.join(" · ")}`
                  : `Gross nhóm ${VAT_RATES.find(([rate]) => rate === value.vatRate)?.[1]}`}
              </small>
            </>,
          )}
        {field(
          "amountOverride",
          "Amount",
          "Tổng tiền thanh toán",
          true,
          grossTags
            ? `${grossTags[2]} = Amount cấp hóa đơn; Amount gợi ý bằng Total + VATAmount.`
            : "Amount = Total + VATAmount. Cần tính hoặc nhập tổng tiền trước khi gửi.",
          <div className="amount-total-control">
            <input
              type="number"
              step="any"
              value={value.amountOverride}
              placeholder="Chưa tính tổng tiền thanh toán"
              onChange={(event) => update("amountOverride", event.target.value)}
            />
            <button
              type="button"
              className="subtle-button"
              disabled={amountStatus.expected === undefined}
              onClick={() => {
                if (amountStatus.expected !== undefined)
                  update("amountOverride", String(amountStatus.expected));
              }}
            >
              Tính lại Amount
            </button>
            <small>
              {amountStatus.expected === undefined
                ? "Kiểm tra Total và VATAmount trước khi tính tổng."
                : `Total + VATAmount = ${format(amountStatus.expected)} ${value.currency}${grossTags ? ` · ${grossTags[2]} lấy từ Amount` : ""}`}
            </small>
          </div>,
        )}
        {adjusting && field(
          "adjustmentType",
          "Type",
          "Loại điều chỉnh",
          true,
          "Tự xác định từ Amount của phần chênh lệch: dương là tăng, âm là giảm, bằng 0 là điều chỉnh thông tin.",
          <output className="adjustment-type-value" tabIndex={0}>
            {adjustmentType(value) === 2 ? "2 · Điều chỉnh tăng" : adjustmentType(value) === 3 ? "3 · Điều chỉnh giảm" : "4 · Điều chỉnh thông tin"}
          </output>,
        )}
        {(mode === "single" || value.sendDefaultVatRate) &&
          value.vatRate === -3 &&
          field(
            "vatRateOther",
            "VATRateOther",
            "Thuế suất khác (%)",
            true,
            "Giá trị từ 0 đến 99.99, tối đa 2 chữ số thập phân.",
            <input
              type="number"
              step="0.01"
              min="0"
              max="99.99"
              value={value.vatRateOther}
              onChange={(event) =>
                mode === "single"
                  ? onChange(changeInvoiceVat(value, -3, event.target.value))
                  : update("vatRateOther", event.target.value)
              }
            />,
          )}
        {field(
          "amountInWords",
          "AmountInWords",
          "Số tiền viết bằng chữ",
          value.profile !== "receipt",
          "API nhận chuỗi bạn gửi. Nút Điền theo Amount đọc số nguyên VND tại trình duyệt; hãy đối chiếu số tiền trước khi gửi.",
          <div className="amount-words-control">
            <textarea
              rows={2}
              value={value.amountInWords}
              maxLength={255}
              onChange={(event) => {
                setWordsEdited(true);
                onChange({
                  ...value,
                  amountInWords: event.target.value,
                  amountInWordsEdited: true,
                });
              }}
            />
            <button
              type="button"
              className="subtle-button"
              disabled={value.currency !== "VND"}
              onClick={() => {
                try {
                  onChange({
                    ...value,
                    amountInWords: amountInWordsVnd(totals.amount),
                    amountInWordsEdited: false,
                  });
                  setWordsEdited(false);
                  setWordError("");
                } catch (error) {
                  setWordError(
                    error instanceof Error
                      ? error.message
                      : "Không đọc được số tiền.",
                  );
                }
              }}
            >
              Điền theo Amount
            </button>
            {wordError && <small role="alert">{wordError}</small>}
          </div>,
        )}
        {needsListAttachment &&
          field(
            "listAttachNum",
            "ListAttachNum",
            "Số bảng kê",
            true,
            "Dòng hàng có Amount âm: bắt buộc nhập số và ngày bảng kê.",
            input("listAttachNum"),
          )}
        {needsListAttachment &&
          field(
            "listAttachDate",
            "ListAttachDate",
            "Ngày bảng kê",
            true,
            "Dòng hàng có Amount âm: bắt buộc nhập ngày bảng kê; XML dùng dd/MM/yyyy.",
            <DateInput
              value={value.listAttachDate}
              onChange={(event) => update("listAttachDate", event.target.value)}
            />,
          )}
      </div>
      {mode === "multi" && (
        <aside
          className={`multi-vat-summary ${multiTotalsMismatch ? "is-warning" : ""}`}
        >
          <div>
            <strong>
              {multiTotalsMismatch
                ? "Tổng hóa đơn đang lệch tổng các dòng"
                : "Tổng nhiều thuế đã khớp các dòng"}
            </strong>
            <span>
              Total {format(multiLineTotals.total)} · VATAmount{" "}
              {format(multiLineTotals.vat)} · Amount{" "}
              {format(multiLineTotals.amount)} {value.currency}
            </span>
          </div>
          {multiTotalsMismatch && (
            <button
              type="button"
              className="subtle-button"
              onClick={() => commitMultiProducts(value.products)}
            >
              Lấy lại tổng từ các dòng
            </button>
          )}
        </aside>
      )}

      <InvoiceGrossSummary value={value} mode={mode} />
      <section className="import-conditional-fields">
        <div className="import-section-heading">
          <h3>Thông tin bổ sung</h3>
        </div>
        <div className="import-expand-card" data-open={showBuyer}>
          <label className="import-expand-toggle">
            <input
              type="checkbox"
              checked={showBuyer}
              disabled={car}
              aria-expanded={showBuyer}
              aria-controls="import-buyer-panel"
              onChange={(event) => {
                onChange({
                  ...value,
                  showExtraBuyer: event.target.checked,
                  ...(!event.target.checked
                    ? {
                        identification: "",
                        phone: "",
                        provinceCode: "",
                        provinceName: "",
                        communeCode: "",
                        communeName: "",
                      }
                    : {}),
                });
              }}
            />
            <UserRound size={19} className="import-expand-icon" />
            <span>
              <strong>Thông tin người mua bổ sung</strong>
              <small>
                {specialGoods
                  ? "CCCD, điện thoại, tỉnh/thành phố và xã/phường"
                  : "CCCD và điện thoại"}
              </small>
            </span>
            <em>{car ? "Dải mua bán xe" : "Tùy chọn"}</em>
            <ChevronDown size={17} className="import-expand-chevron" />
          </label>
          {showBuyer && (
            <div className="import-expand-body" id="import-buyer-panel">
              <p className="import-expand-hint">
                {car
                  ? "Tự mở theo dải mua bán xe. Điền các trường có dấu *; CCCD là thông tin bổ sung."
                  : "Chỉ điền khi cần bổ sung thông tin người mua."}
                {specialGoods &&
                  " Tỉnh và xã dùng danh mục hành chính cố định theo Quyết định 19/2025/QĐ-TTg."}
              </p>
              <div className="form-grid">
                {field(
                  "identification",
                  "CusIdentification",
                  "CCCD",
                  false,
                  "9 hoặc 12 chữ số.",
                  input("identification"),
                )}
                {field(
                  "phone",
                  "CusPhone",
                  "Điện thoại",
                  car,
                  "Bắt buộc khi cấu hình dải là mua bán xe.",
                  input("phone"),
                )}
                {specialGoods &&
                  field(
                    "provinceCode",
                    "ProvinceCode",
                    "Mã tỉnh/thành phố",
                    car,
                    "Chọn từ danh mục hành chính; hệ thống tự điền đồng thời ProvinceCode và ProvinceName.",
                    <StyledSelect
                      searchable
                      searchPlaceholder="Tìm mã hoặc tên tỉnh/thành phố..."
                      value={value.provinceCode}
                      onChange={(provinceCode) => {
                        const province = VIETNAM_PROVINCES.find(
                          (item) => item.code === provinceCode,
                        );
                        onChange({
                          ...value,
                          provinceCode,
                          provinceName: province?.name ?? "",
                          communeCode: "",
                          communeName: "",
                        });
                      }}
                      options={[
                        { value: "", label: "Chọn tỉnh/thành phố" },
                        ...VIETNAM_PROVINCES.map((item) => ({
                          value: item.code,
                          label: `${item.code} · ${item.name}`,
                        })),
                      ]}
                    />,
                  )}
                {specialGoods &&
                  field(
                    "provinceName",
                    "ProvinceName",
                    "Tên tỉnh/thành phố",
                    car,
                    "Tự động lấy theo mã tỉnh đã chọn, không nhập thủ công.",
                    <input
                      value={value.provinceName}
                      readOnly
                      placeholder="Tự điền theo mã tỉnh"
                    />,
                  )}
                {specialGoods &&
                  field(
                    "communeCode",
                    "CommuneCode",
                    "Mã xã/phường",
                    car,
                    "Chỉ hiển thị xã/phường thuộc tỉnh đã chọn; hệ thống tự điền đồng thời CommuneCode và CommuneName.",
                    <StyledSelect
                      searchable
                      searchPlaceholder="Tìm mã hoặc tên xã/phường..."
                      value={value.communeCode}
                      disabled={!value.provinceCode}
                      onChange={(communeCode) => {
                        const commune = communeOptions.find(
                          (item) => item.code === communeCode,
                        );
                        onChange({
                          ...value,
                          communeCode,
                          communeName: commune?.name ?? "",
                        });
                      }}
                      options={[
                        {
                          value: "",
                          label: value.provinceCode
                            ? "Chọn xã/phường"
                            : "Chọn tỉnh trước",
                        },
                        ...communeOptions.map((item) => ({
                          value: item.code,
                          label: `${item.code} · ${item.name}`,
                        })),
                      ]}
                    />,
                  )}
                {specialGoods &&
                  field(
                    "communeName",
                    "CommuneName",
                    "Tên xã/phường",
                    car,
                    "Tự động lấy theo mã xã/phường đã chọn, không nhập thủ công.",
                    <input
                      value={value.communeName}
                      readOnly
                      placeholder="Tự điền theo mã xã/phường"
                    />,
                  )}
              </div>
            </div>
          )}
        </div>
        <div className="import-expand-card" data-open={showLocation}>
          <label className="import-expand-toggle">
            <input
              type="checkbox"
              checked={showLocation}
              aria-expanded={showLocation}
              aria-controls="import-location-panel"
              onChange={(event) => {
                onChange({
                  ...value,
                  showBusinessLocation: event.target.checked,
                  ...(!event.target.checked
                    ? {
                        locationCode: "",
                        locationName: "",
                        locationAddress: "",
                      }
                    : {}),
                });
              }}
            />
            <MapPin size={19} className="import-expand-icon" />
            <span>
              <strong>Địa điểm kinh doanh</strong>
              <small>Bổ sung mã, tên và địa chỉ địa điểm kinh doanh</small>
            </span>
            <em>Tùy chọn</em>
            <ChevronDown size={17} className="import-expand-chevron" />
          </label>
          {showLocation && (
            <div className="import-expand-body" id="import-location-panel">
              <p className="import-expand-hint">
                Cả ba trường trống: hệ thống có thể tự điền theo cấu hình công
                ty.
              </p>
              <div className="form-grid import-location-fields">
                {(
                  [
                    ["locationCode", "LocationCode", "Mã địa điểm"],
                    ["locationName", "LocationName", "Tên địa điểm"],
                    ["locationAddress", "LocationAddress", "Địa chỉ địa điểm"],
                  ] as const
                ).map(([key, tag, label]) =>
                  field(
                    key,
                    tag,
                    label,
                    false,
                    key === "locationCode"
                      ? "Không bắt buộc, tối đa 5 ký tự. Cả ba trống: API tự điền nếu công ty đã cấu hình."
                      : "Không bắt buộc, tối đa 400 ký tự.",
                    input(key),
                  ),
                )}
              </div>
            </div>
          )}
        </div>
      </section>
      {/* <details className="import-unsupported-note">
        <summary>Lưu ý về các trường API chưa hỗ trợ</summary>
        <p className="import-full-note">
          API hiện chưa nhận các thẻ người mua nước ngoài theo NĐ 254
          (CusForeignOrgId, NationalityCode, CusNationality) và
          BusinessProdGroupCode. Gửi các thẻ này sẽ bị lỗi 400 nên sandbox không
          có ô nhập.
        </p>
      </details> */}
      {/* <details className="product-api-options">
        <summary>Cửa hàng và lệ phí</summary>
        <div className="product-api-controls">
          <div className="form-grid">
            {field(
              "storeCode",
              "StoreCode",
              "Mã cửa hàng",
              false,
              "Không bắt buộc, tối đa 50 ký tự.",
              input("storeCode", 50),
            )}
            {field(
              "storeName",
              "StoreName",
              "Tên cửa hàng",
              false,
              "Không bắt buộc, tối đa 400 ký tự.",
              input("storeName", 400),
            )}
          </div>
          {value.fees.map((fee, feeIndex) => (
            <section className="import-product" key={feeIndex}>
              <div className="import-section-heading">
                <h4>Lệ phí {feeIndex + 1}</h4>
                <button
                  type="button"
                  className="subtle-button"
                  onClick={() =>
                    update(
                      "fees",
                      value.fees.filter((_, index) => index !== feeIndex),
                    )
                  }
                >
                  Xóa lệ phí
                </button>
              </div>
              <div className="form-grid">
                {(
                  [
                    ["name", "Name", "Tên phí"],
                    ["amount", "Amount", "Tiền phí"],
                    ["feeRate", "FeeRate", "Tỷ lệ phí"],
                    ["vatRate", "VATRate", "Thuế suất phí"],
                    ["vatRateOther", "VATRateOther", "Thuế khác (%)"],
                    ["vatAmount", "VATAmount", "Tiền thuế phí"],
                    ["totalCharge", "TotalCharge", "Tổng phí"],
                  ] as const
                ).map(([key, tag, label]) => (
                  <label
                    key={key}
                    className="field"
                    id={`invoice-field-${encodeURIComponent(`fees[${feeIndex}].${key}`)}`}
                    data-xml-tag={tag}
                    data-xml-scope="fee"
                    data-xml-index={feeIndex}
                  >
                    <span>
                      {tag} · {label}
                      {["name", "amount"].includes(key) && (
                        <b className="required-star">*</b>
                      )}
                    </span>
                    <input
                      type={key === "name" ? "text" : "number"}
                      step="any"
                      maxLength={key === "name" ? 100 : undefined}
                      value={fee[key]}
                      onChange={(event) =>
                        update(
                          "fees",
                          value.fees.map((row, index) =>
                            index === feeIndex
                              ? { ...row, [key]: event.target.value }
                              : row,
                          ),
                        )
                      }
                    />
                    {issues
                      .filter(
                        (issue) => issue.field === `fees[${feeIndex}].${key}`,
                      )
                      .map((issue) => (
                        <small
                          key={issue.field}
                          className="field-validation-message"
                        >
                          {issue.message}
                        </small>
                      ))}
                  </label>
                ))}
              </div>
            </section>
          ))}
          <button
            type="button"
            className="subtle-button"
            onClick={() =>
              update("fees", [
                ...value.fees,
                {
                  name: "",
                  amount: "",
                  feeRate: "",
                  vatRate: "",
                  vatRateOther: "",
                  vatAmount: "",
                  totalCharge: "",
                },
              ])
            }
          >
            <Plus size={14} />
            Thêm lệ phí
          </button>
        </div>
      </details> */}
    </div>
  );
}
