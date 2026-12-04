"use client";

import Image from "next/image";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowUpRight,
  Braces,
  Check,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Clock3,
  Copy,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  WandSparkles,
} from "lucide-react";
import { ResponsePanel, HighlightedJson } from "./response-panel";
import { DateInput } from "./date-input";
import { XmlValidator } from "./xml-validator";
import { InvoiceOptions, InvoiceAdvanced } from "./invoice-options";
import { SpecialExtraFields } from "./special-extra-fields";
import { StyledSelect } from "./styled-select";
import { InvoiceSetupWizard } from "./invoice-setup-wizard";
import { InvoiceBatchManager } from "./invoice-batch-manager";
import {
  InvoiceApiRequestPanel,
  RequestEndpoint,
} from "./invoice-api-request-panel";
import {
  initialInvoice,
  buildInvoice,
  calculateInvoice,
  calculateProduct,
  createEmptyInvoice,
  VAT_RATES,
  FEATURES,
} from "@/lib/softdreams/invoice";
import { invoiceIssues, INVOICE_LIMITS } from "@/lib/softdreams/validate";
import { SOFTDREAMS_APIS } from "@/lib/softdreams/endpoints";
import {
  validateInvoiceBatch,
  MAX_INVOICES_PER_REQUEST,
  SHARED_INVOICE_FIELDS,
  createInvoiceIkey,
} from "@/lib/softdreams/invoice-batch";
import type { InvoiceInput } from "@/lib/softdreams/invoice";
import { ImportInvoiceForm } from "./import-invoice-form";
import { InvoiceLivePreview } from "./invoice-live-preview";
import {
  companyPreview,
  type CompanySimulation,
} from "@/lib/softdreams/company-preview";
import type { XmlScope, XmlSelection } from "@/lib/softdreams/xml-selection";
import {
  useXmlHighlight,
  computeErrorXmls,
} from "@/lib/softdreams/use-xml-highlight";
import {
  HighlightedXml,
  findRawXmlHighlightRanges,
  findRawXmlValueRange,
  xmlSelectionFromClick,
  focusXmlFormField,
} from "./request-xml-preview";
import { IMPORT_FIELD_HELP } from "@/lib/softdreams/import-field-help";
import {
  buildHtmlInvoiceBatch,
  toHtmlVatInvoice,
  htmlFormIssues,
} from "@/lib/softdreams/html-invoice";
import { invoiceRequestView } from "@/lib/softdreams/invoice-request-view";
import {
  recalculateMultiVatProduct,
  syncMultiVatInvoice,
} from "@/lib/softdreams/multi-vat";
import { InvoiceIssuesPopup } from "./invoice-issues-popup";
import { switchVatForm } from "@/lib/softdreams/vat-form";
import { applyInvoiceRange } from "@/lib/softdreams/invoice-range";
import {
  ReplacementSandbox,
  AdjustmentSandbox,
  type ReplacementPreview,
} from "./replacement-sandbox";
import {
  ImportAndIssueSandbox,
  type IssuePreview,
} from "./import-and-issue-sandbox";
import { CancelInvoiceSandbox } from "./cancel-invoice-sandbox";
import {
  SPECIAL_INVOICE_TYPES,
  filterStripsByStatus,
  stripDocumentType,
  stripYear,
  stripIsInUse,
  stripStatusLabel,
  stripKey,
  stripVatMode,
  templateVatMode,
  stripFormIssue,
  stripRangeCounts,
  type InvoiceStrip,
  type RegisteredTemplate,
} from "@/lib/softdreams/invoice-strips";

type TemplateId =
  | "invoice"
  | "import-and-issue"
  | "replace-invoice"
  | "adjust-invoice"
  | "cancel-invoice";
type AuthType = "none" | "bearer" | "basic" | "apikey";
const InvoiceValidationContext = createContext<Map<string, string[]>>(
  new Map(),
);
const XML_TAG_NAMES = [
  "PayOrderOrgAddress",
  "BudgetaryRelationshipCode",
  "PayOrderOrgTaxCode",
  "PayOrderOrgName",
  "TaxFreeDeductions",
  "CusIdentification",
  "AmountInWords",
  "DiscountAmount",
  "VATRateOther",
  "TotalCharge",
  "LocationAddress",
  "LocationCode",
  "LocationName",
  "CusBankName",
  "CusBankNo",
  "CusTaxCode",
  "CusAddress",
  "CusEmails",
  "CusPhone",
  "ProvinceCode",
  "ProvinceName",
  "CommuneCode",
  "CommuneName",
  "ListAttachNum",
  "ListAttachDate",
  "ProfileCode",
  "TaxAuthorityCode",
  "ExchangeRate",
  "StoreCode",
  "StoreName",
  "PaymentMethod",
  "ArisingDate",
  "CurrencyUnit",
  "ProdQuantity",
  "ProdPrice",
  "ProdName",
  "ProdUnit",
  "VATAmount",
  "VATRate",
  "Discount",
  "InvoiceFees",
  "InvoiceFee",
  "EmailCC",
  "Total",
  "Amount",
  "Extra",
  "Feature",
  "Fkey",
  "Ikey",
  "InvNo",
  "CusCode",
  "Buyer",
  "CusName",
  "Email",
  "Note",
  "ComAddress",
  "No",
  "Code",
  "PassportNo",
  "Name",
  "FeeRate",
].sort((a, b) => b.length - a.length);
function resolveXmlTag(label: string) {
  return XML_TAG_NAMES.find((tag) => label.includes(tag));
}
type Result = {
  status: number;
  statusText: string;
  duration: number;
  size: number;
  headers: Record<string, string>;
  body: string;
  ok: boolean;
  simulated?: boolean;
} | null;

const templates: {
  id: TemplateId;
  name: string;
  path: string;
  method: string;
}[] = [
  {
    id: "invoice",
    name: "Import hóa đơn",
    ...SOFTDREAMS_APIS.invoice,
  },
  {
    id: "import-and-issue",
    name: "Tạo và phát hành hóa đơn",
    ...SOFTDREAMS_APIS["import-and-issue"],
  },
  {
    id: "replace-invoice",
    name: "Thay thế hóa đơn",
    ...SOFTDREAMS_APIS["replace-invoice"],
  },
  {
    id: "adjust-invoice",
    name: "Điều chỉnh hóa đơn",
    ...SOFTDREAMS_APIS["adjust-invoice"],
  },
  {
    id: "cancel-invoice",
    name: "Hủy hóa đơn",
    ...SOFTDREAMS_APIS["cancel-invoice"],
  },
];

function Help({ children }: { children: string }) {
  return (
    <span className="help-tip" tabIndex={0} aria-label={children}>
      <CircleHelp size={13} />
      <span role="tooltip">{children}</span>
    </span>
  );
}

export function ApiSandbox({ domain }: { domain: string }) {
  const [workspaceView, setWorkspaceView] = useState<"request" | "xml">(
    "request",
  );
  const [template, setTemplate] = useState<TemplateId>("invoice");
  const [replacementPreview, setReplacementPreview] =
    useState<ReplacementPreview | null>(null);
  const [adjustmentPreview, setAdjustmentPreview] =
    useState<ReplacementPreview | null>(null);
  const [issuePreview, setIssuePreview] = useState<IssuePreview | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const templateTriggerRef = useRef<HTMLButtonElement>(null);
  const templateOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const method: string = SOFTDREAMS_APIS[template].method;
  const selectedTemplate =
    templates.find((item) => item.id === template) ?? templates[0];
  const apiPath = selectedTemplate.path;
  const isInvoice = template === "invoice";
  const [auth, setAuth] = useState<AuthType>("none");
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [apiKeyName, setApiKeyName] = useState("x-api-key");
  const [invoices, setInvoices] = useState<InvoiceInput[]>([
    {
      ...initialInvoice,
      amountOverride: String(calculateInvoice(initialInvoice).amount),
    },
  ]);
  const [selectedInvoice, setSelectedInvoice] = useState(0);
  const [pendingIssueFocus, setPendingIssueFocus] = useState<{
    invoiceIndex: number;
    field: string;
  } | null>(null);
  const invoice = invoices[selectedInvoice];
  function setInvoice(update: React.SetStateAction<InvoiceInput>) {
    setInvoices((current) => {
      const updated =
        typeof update === "function"
          ? update(current[selectedInvoice])
          : update;
      const next =
        template === "invoice"
          ? { ...updated, profile: "tt78", convert: 0 }
          : updated;
      return current.map((row, index) =>
        index === selectedInvoice
          ? next
          : {
              ...row,
              ...Object.fromEntries(
                SHARED_INVOICE_FIELDS.map((key) => [key, next[key]]),
              ),
              ...(next.specialInvoice !== row.specialInvoice
                ? {
                    products: row.products.map((product) =>
                      product.feature === "5"
                        ? { ...product, extra: "" }
                        : product,
                    ),
                  }
                : {}),
              ...(next.profile === "receipt" && row.profile !== "receipt"
                ? {
                    vatRate: -1,
                    vatRateOther: "",
                    currency: "VND",
                    vatAmountOverride: "",
                    products: row.products.map((product) => ({
                      ...product,
                      vat: -1,
                      vatRateOther: "",
                      vatAmountOverride: "",
                      feature: product.feature === "4" ? "4" : "1",
                      ...(product.feature === "5" ? { extra: "" } : {}),
                    })),
                  }
                : {}),
            },
      );
    });
  }
  const [result, setResult] = useState<Result>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<
    "request" | "xml" | "response" | "invoice-preview"
  >("request");
  const [copied, setCopied] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showConfig, setShowConfig] = useState(false);
  const [invoiceStrips, setInvoiceStrips] = useState<InvoiceStrip[]>([]);
  const [registeredTemplates, setRegisteredTemplates] = useState<
    RegisteredTemplate[]
  >([]);
  const [templateDetail, setTemplateDetail] =
    useState<RegisteredTemplate | null>(null);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [stripsLoading, setStripsLoading] = useState(false);
  const [stripsError, setStripsError] = useState("");
  const [setupRangeType, setSetupRangeType] = useState("");
  const [showAllPatterns, setShowAllPatterns] = useState(false);
  const [selectedStripKey, setSelectedStripKey] = useState("");
  const [invoiceSetupComplete, setInvoiceSetupComplete] = useState(false);
  const [vatModeChosen, setVatModeChosen] = useState(false);
  const [invoiceModes, setInvoiceModes] = useState<Array<"single" | "multi">>([
    "single",
  ]);
  const [invoiceListFilter, setInvoiceListFilter] = useState<
    "all" | "errors" | "valid"
  >("all");
  const invoiceMode = invoiceModes[selectedInvoice] ?? "single";
  const selectedStrip = invoiceStrips.find(
    (strip) => stripKey(strip) === selectedStripKey,
  );
  const invoiceFormVisible =
    template !== "invoice" ||
    (invoiceSetupComplete &&
      !!selectedStrip &&
      !!setupRangeType &&
      !stripFormIssue(selectedStrip));
  const registeredTemplate =
    registeredTemplates.find(
      (item) =>
        selectedStrip?.registerID && item.id === selectedStrip.registerID,
    ) ??
    registeredTemplates.find(
      (item) =>
        String(item.InvPattern ?? "").toUpperCase() ===
        String(selectedStrip?.pattern ?? "").toUpperCase(),
    );
  const statusFilteredStrips = useMemo(
    () => filterStripsByStatus(invoiceStrips, showAllPatterns),
    [invoiceStrips, showAllPatterns],
  );
  const rangeCounts = useMemo(
    () => stripRangeCounts(statusFilteredStrips, "invoice"),
    [statusFilteredStrips],
  );
  const filteredStrips = useMemo(
    () =>
      statusFilteredStrips
        .filter(
          (strip) =>
            stripDocumentType(strip) === "invoice" &&
            String(strip.specialInvoice ?? 0) === setupRangeType,
        )
        .sort(
          (a, b) =>
            Number(stripIsInUse(b)) - Number(stripIsInUse(a)) ||
            (stripYear(b.pattern) ?? 0) - (stripYear(a.pattern) ?? 0) ||
            b.startDate.localeCompare(a.startDate),
        ),
    [statusFilteredStrips, setupRangeType],
  );
  useEffect(() => {
    if (
      ![
        "invoice",
        "import-and-issue",
        "replace-invoice",
        "adjust-invoice",
        "cancel-invoice",
      ].includes(template) ||
      invoiceStrips.length
    )
      return;
    let cancelled = false;
    setStripsLoading(true);
    fetch("/api/invoice-strip/getStripsInfo", {
      method: "POST",
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Không lấy được dải hóa đơn.");
        return Array.isArray(data) ? data : (data.data ?? data.result ?? []);
      })
      .then((data: InvoiceStrip[]) => {
        if (!cancelled) setInvoiceStrips(data);
      })
      .catch((error) => {
        if (!cancelled)
          setStripsError(
            error instanceof Error
              ? error.message
              : "Không lấy được dải hóa đơn.",
          );
      })
      .finally(() => {
        if (!cancelled) setStripsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [template, invoiceStrips.length]);
  useEffect(() => {
    if (
      ![
        "invoice",
        "import-and-issue",
        "replace-invoice",
        "adjust-invoice",
        "cancel-invoice",
      ].includes(template) ||
      registeredTemplates.length
    )
      return;
    fetch("/api/company/getRegister", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Không lấy được mẫu đã đăng ký.");
        return Array.isArray(data) ? data : (data.data ?? data.result ?? []);
      })
      .then((data: RegisteredTemplate[]) => setRegisteredTemplates(data))
      .catch(() => {
        /* getRegister chỉ bổ sung mô tả; không chặn việc chọn dải từ getStripsInfo. */
      });
  }, [template, registeredTemplates.length]);
  useEffect(() => {
    if (!selectedStrip) return;
    const nextMode = stripVatMode(selectedStrip);
    setInvoices((current) =>
      current.map((row) => ({
        ...applyInvoiceRange(row, String(selectedStrip.specialInvoice ?? 0)),
        pattern: selectedStrip.pattern,
        serial: selectedStrip.serial || "",
      })),
    );
    if (nextMode) setInvoiceModes((current) => current.map(() => nextMode));
  }, [selectedStripKey]);
  useEffect(() => {
    if (!selectedStrip || vatModeChosen) return;
    const preferred =
      templateVatMode(
        templateDetail?.InvoiceView ?? registeredTemplate?.InvoiceView,
      ) ?? stripVatMode(selectedStrip);
    if (preferred) setInvoiceModes((current) => current.map(() => preferred));
  }, [
    selectedStripKey,
    templateDetail?.InvoiceView,
    registeredTemplate?.InvoiceView,
    vatModeChosen,
  ]);
  useEffect(() => {
    if (!selectedStrip?.pattern) {
      setTemplateDetail(null);
      setTemplateLoading(false);
      return;
    }
    const controller = new AbortController();
    setTemplateDetail(null);
    setTemplateLoading(true);
    fetch(
      `/api/category/getregistertemp?pattern=${encodeURIComponent(selectedStrip.pattern)}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Không lấy được chi tiết mẫu.");
        return data.data ?? data.result ?? data;
      })
      .then((data: RegisteredTemplate) => {
        if (!controller.signal.aborted) setTemplateDetail(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setTemplateDetail(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setTemplateLoading(false);
      });
    return () => controller.abort();
  }, [selectedStrip?.pattern]);
  const [companySimulation, setCompanySimulation] = useState<CompanySimulation>(
    { notValidate: false, skipVat8: false, from: "", to: "" },
  );
  const simulatedCompanyReport = useMemo(
    () =>
      companyPreview(
        template === "invoice"
          ? toHtmlVatInvoice(invoice, invoiceMode)
          : invoice,
        companySimulation,
      ),
    [invoice, invoiceMode, companySimulation, template],
  );
  function setInvoiceMode(mode: "single" | "multi") {
    setInvoiceModes((current) =>
      current.map((value, index) => (index === selectedInvoice ? mode : value)),
    );
    setInvoices((current) =>
      current.map((row, index) => {
        if (index !== selectedInvoice) return row;
        return switchVatForm(row, mode);
      }),
    );
  }
  const {
    focusedXml,
    setFocusedXml,
    activeXml,
    setActiveXml,
    makeFormPanelProps,
  } = useXmlHighlight();
  const [explanation, setExplanation] = useState<XmlSelection | null>(null);
  const htmlInvoices = useMemo(
    () =>
      invoices.map((row, index) =>
        toHtmlVatInvoice(row, invoiceModes[index] ?? "single"),
      ),
    [invoices, invoiceModes],
  );

  const xmlBody = useMemo(
    () =>
      template === "invoice"
        ? buildHtmlInvoiceBatch(htmlInvoices, invoiceModes)
        : buildInvoice(invoice),
    [invoice, htmlInvoices, invoiceModes, template],
  );
  const body = useMemo(() => {
    if (template === "invoice")
      return JSON.stringify(
        {
          XmlData: xmlBody,
          ...(invoice.pattern.trim()
            ? { Pattern: invoice.pattern.trim().toUpperCase() }
            : {}),
          ...(invoice.serial.trim() ? { Serial: invoice.serial } : {}),
        },
        null,
        2,
      );
    return "{}";
  }, [template, xmlBody, invoice.pattern, invoice.serial, invoice.convert]);
  const displayXmlBody = useMemo(
    () =>
      template === "invoice"
        ? invoiceRequestView(xmlBody, invoices, invoiceModes)
        : xmlBody,
    [template, xmlBody, invoices, invoiceModes],
  );
  const requestPreview = useMemo(() => {
    const headers = method === "GET" ? [] : ["Content-Type: application/json"];
    if (template === "invoice")
      headers.push("Authentication: •••••••• (tự sinh trên server)");
    if (template !== "invoice" && auth === "bearer")
      headers.push("Authorization: Bearer ••••••••");
    if (template !== "invoice" && auth === "basic")
      headers.push("Authorization: Basic ••••••••");
    if (template !== "invoice" && auth === "apikey")
      headers.push(`${apiKeyName || "x-api-key"}: ••••••••`);
    const requestBody =
      template === "invoice"
        ? JSON.stringify(
            { ...JSON.parse(body), XmlData: displayXmlBody },
            null,
            2,
          )
        : body;
    return `${method} ${domain.replace(/\/+$/, "")}${apiPath}${headers.length ? `\n${headers.join("\n")}` : ""}${method !== "GET" ? `\n\n${requestBody}` : ""}`;
  }, [
    auth,
    method,
    domain,
    apiPath,
    body,
    apiKeyName,
    isInvoice,
    displayXmlBody,
    template,
  ]);
  const invoiceTotals = useMemo(() => calculateInvoice(invoice), [invoice]);
  const batchIssues = useMemo(
    () =>
      (template === "invoice" ? htmlInvoices : invoices).map((row, index) => {
        const issues = invoiceIssues({
          ...row,
          tax: row.tax.replace(/\s/g, ""),
        }).map((issue) => {
          if (template !== "invoice") return issue;
          const productVat = issue.field.match(
            /^products\[(\d+)\]\.(vatRate|vatRateOther)$/,
          );
          if (!productVat) return issue;
          if (
            (invoiceModes[index] ?? "single") === "single" &&
            !invoices[index].products[Number(productVat[1])]?.feature
          )
            return {
              ...issue,
              field: productVat[2] === "vatRate" ? "vatRate" : "vatRateOther",
            };
          return {
            ...issue,
            field: `products[${productVat[1]}].${productVat[2] === "vatRate" ? "vat" : "vatRateOther"}`,
          };
        });
        if (template === "invoice")
          issues.push(
            ...htmlFormIssues(invoices[index], invoiceModes[index] ?? "single"),
          );
        if (
          row.ikey.trim() &&
          invoices.filter((other) => other.ikey.trim() === row.ikey.trim())
            .length > 1
        )
          issues.push({
            field: "ikey",
            message: "Ikey bị trùng với hóa đơn khác trong gói.",
          });
        return issues;
      }),
    [invoices, htmlInvoices, invoiceModes, template],
  );
  const formIssues = batchIssues[selectedInvoice];
  const errorXmls = useMemo(
    () => computeErrorXmls(formIssues, selectedInvoice),
    [formIssues, selectedInvoice],
  );
  const allInvoiceListOptions = invoices.map((row, index) => ({
    value: index,
    label: `Hóa đơn ${index + 1} · ${row.customer || row.buyer || "Chưa nhập khách hàng"}`,
    keywords: row.ikey,
    status: batchIssues[index].length
      ? `${batchIssues[index].length} lỗi cần sửa`
      : "Đủ dữ liệu",
    tone: batchIssues[index].length
      ? ("danger" as const)
      : ("success" as const),
  }));
  const matchingInvoiceListOptions = allInvoiceListOptions.filter(
    (option) =>
      invoiceListFilter === "all" ||
      (invoiceListFilter === "errors"
        ? batchIssues[Number(option.value)].length > 0
        : batchIssues[Number(option.value)].length === 0),
  );
  const invoiceListOptions = matchingInvoiceListOptions.some(
    (option) => Number(option.value) === selectedInvoice,
  )
    ? matchingInvoiceListOptions
    : [allInvoiceListOptions[selectedInvoice]!, ...matchingInvoiceListOptions];
  function changeInvoiceListFilter(filter: "all" | "errors" | "valid") {
    setInvoiceListFilter(filter);
    const matches = (index: number) =>
      filter === "all" ||
      (filter === "errors"
        ? batchIssues[index].length > 0
        : batchIssues[index].length === 0);
    if (!matches(selectedInvoice)) {
      const nextIndex = invoices.findIndex((_, index) => matches(index));
      if (nextIndex >= 0) selectInvoice(nextIndex);
    }
  }
  const invoiceIssuesByField = useMemo(() => {
    const grouped = new Map<string, string[]>();
    for (const issue of formIssues)
      grouped.set(issue.field, [
        ...(grouped.get(issue.field) ?? []),
        issue.message,
      ]);
    return grouped;
  }, [formIssues]);
  function clearForm() {
    setInvoiceSetupComplete(false);
    setSetupRangeType("");
    setShowAllPatterns(false);
    setSelectedStripKey("");
    setInvoiceListFilter("all");
    setExplanation(null);
    setInvoices([createEmptyInvoice()]);
    setInvoiceModes(["single"]);
    setCompanySimulation({
      notValidate: false,
      skipVat8: false,
      from: "",
      to: "",
    });
    setSelectedInvoice(0);
    setFocusedXml(null);
    setSecret("");
    setAuth("none");
    setApiKeyName("x-api-key");
    setResult(null);
    setError("");
  }

  function selectInvoice(index: number) {
    setSelectedInvoice(index);
    setFocusedXml(null);
  }
  function focusInvoiceIssue(index: number, issue: { field: string }) {
    const productIndex = issue.field.match(
      /^products\[(\d+)\]\.extra(?:\.|$)/,
    )?.[1];
    const targetField =
      productIndex !== undefined && invoices[index].specialInvoice === "0"
        ? `products[${productIndex}].feature`
        : issue.field;
    if (targetField !== issue.field)
      setExplanation({
        tag: "Feature",
        scope: "product",
        index: Number(productIndex),
        invoiceIndex: index,
      });
    else setExplanation(null);
    setPendingIssueFocus({ invoiceIndex: index, field: targetField });
    selectInvoice(index);
  }
  useEffect(() => {
    if (
      !pendingIssueFocus ||
      pendingIssueFocus.invoiceIndex !== selectedInvoice
    )
      return;
    const frame = requestAnimationFrame(() => {
      document
        .querySelectorAll<HTMLElement>("[data-issue-focused]")
        .forEach((element) => element.removeAttribute("data-issue-focused"));
      const field = document.getElementById(
        `invoice-field-${encodeURIComponent(pendingIssueFocus.field)}`,
      );
      if (!field) return;
      let details = field.closest("details");
      while (details) {
        details.open = true;
        details = details.parentElement?.closest("details") ?? null;
      }
      field.setAttribute("data-issue-focused", "true");
      field.scrollIntoView({ behavior: "smooth", block: "center" });
      field
        .querySelector<HTMLElement>(
          'input:not([type="hidden"]):not([readonly]), select, textarea, .styled-select-trigger, .date-picker-trigger',
        )
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingIssueFocus, selectedInvoice]);
  function addInvoice(copy = false) {
    if (invoices.length >= MAX_INVOICES_PER_REQUEST || loading) return;
    const next = copy ? structuredClone(invoice) : createEmptyInvoice();
    for (const key of SHARED_INVOICE_FIELDS)
      Reflect.set(next, key, invoice[key]);
    next.ikey = createInvoiceIkey();
    // Reference and tax authority codes identify the original invoice and cannot be copied.
    if (copy) {
      next.fkey = "";
      next.taxAuthorityCode = "";
    }
    setInvoices((current) => [
      ...current,
      copy ? next : applyInvoiceRange(next, invoice.specialInvoice),
    ]);
    setInvoiceModes((current) => [...current, invoiceMode]);
    selectInvoice(invoices.length);
  }
  function removeInvoice() {
    if (invoices.length === 1 || loading) return;
    setInvoices((current) =>
      current.filter((_, index) => index !== selectedInvoice),
    );
    setInvoiceModes((current) =>
      current.filter((_, index) => index !== selectedInvoice),
    );
    selectInvoice(Math.max(0, selectedInvoice - 1));
  }

  function changeTemplate(id: TemplateId) {
    setExplanation(null);
    setTemplate(id);
    if (id === "cancel-invoice") setWorkspaceView("request");
    if (id === "invoice") {
      setInvoices((current) =>
        current.map((row) => ({
          ...row,
          profile: "tt78",
          convert: 0,
          products: row.products.map((product) => ({
            ...product,
            vat: row.vatRate,
            vatRateOther: row.vatRateOther,
          })),
        })),
      );
      setInvoiceModes((current) => current.map(() => "single"));
    }
    setFocusedXml(null);
    setActiveTab("request");
    setResult(null);
    setError("");
  }

  function handleTemplatePickerKeyDown(
    event: React.KeyboardEvent<HTMLDivElement>,
  ) {
    if (event.key === "Escape" && templateOpen) {
      event.preventDefault();
      setTemplateOpen(false);
      templateTriggerRef.current?.focus();
      return;
    }

    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;

    const options = templateOptionRefs.current.filter(
      (option): option is HTMLButtonElement => option !== null,
    );
    if (!templateOpen) {
      event.preventDefault();
      setTemplateOpen(true);
      window.requestAnimationFrame(() =>
        templateOptionRefs.current[
          event.key === "ArrowDown" ? 0 : templates.length - 1
        ]?.focus(),
      );
      return;
    }

    const currentIndex = options.findIndex(
      (option) => option === document.activeElement,
    );
    const direction = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex =
      currentIndex === -1
        ? 0
        : (currentIndex + direction + options.length) % options.length;
    event.preventDefault();
    options[nextIndex]?.focus();
  }

  function scrollToResponse() {
    requestAnimationFrame(() =>
      document
        .getElementById("api-response")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
    );
  }

  async function sendRequest() {
    if (
      template === "replace-invoice" ||
      template === "adjust-invoice" ||
      template === "import-and-issue" ||
      template === "cancel-invoice"
    )
      return;
    if (!invoiceFormVisible) return;
    setError("");
    setResult(null);
    if (template === "invoice") {
      try {
        const invalidIndex = batchIssues.findIndex(
          (issues) => issues.length > 0,
        );
        if (invalidIndex >= 0) {
          focusInvoiceIssue(invalidIndex, batchIssues[invalidIndex][0]);
          throw new Error(
            `Hóa đơn ${invalidIndex + 1} có ${batchIssues[invalidIndex].length} lỗi. Sửa các trường được đánh dấu trước khi gửi cả gói.`,
          );
        }
        validateInvoiceBatch(htmlInvoices);
        setLoading(true);
        scrollToResponse();
        const response = await fetch("/api/invoice-drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invoices: htmlInvoices,
            modes: invoiceModes,
            form: "html-vat",
          }),
          signal: AbortSignal.timeout(35000),
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.message || "Không thể gửi hóa đơn.");
        setResult(data);
        scrollToResponse();
      } catch (caught) {
        setError(
          caught instanceof Error ? caught.message : "Không thể gửi hóa đơn.",
        );
      } finally {
        setLoading(false);
      }
      return;
    }
    let endpoint: URL;
    try {
      const base = new URL(domain);
      if (!["http:", "https:"].includes(base.protocol)) {
        setError("Chỉ hỗ trợ domain HTTP hoặc HTTPS.");
        return;
      }
      if (base.pathname !== "/" || base.search || base.hash) {
        setError(
          "Chỉ nhập domain gốc; path API sẽ được thêm tự động theo mẫu đã chọn.",
        );
        return;
      }
      endpoint = new URL(apiPath, base.origin);
    } catch {
      setError(
        "Domain chưa hợp lệ. Hãy nhập domain đầy đủ, ví dụ https://api.example.com",
      );
      return;
    }
    let parsedBody: unknown;
    if (method !== "GET" && body) {
      try {
        parsedBody = JSON.parse(body);
      } catch {
        setError("Body cần là JSON hợp lệ trước khi gửi.");
        return;
      }
    }
    setLoading(true);
    scrollToResponse();
    const started = performance.now();
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 30000);
    try {
      const requestHeaders = new Headers();
      if (method !== "GET")
        requestHeaders.set("Content-Type", "application/json");
      if (auth === "bearer" && secret)
        requestHeaders.set("Authorization", `Bearer ${secret}`);
      if (auth === "basic" && secret)
        requestHeaders.set("Authorization", `Basic ${btoa(secret)}`);
      if (auth === "apikey" && secret)
        requestHeaders.set(apiKeyName || "x-api-key", secret);
      let requestUrl = endpoint.toString();
      if (method === "GET" && parsedBody && typeof parsedBody === "object") {
        Object.entries(parsedBody).forEach(([key, value]) =>
          endpoint.searchParams.set(
            key,
            Array.isArray(value) ? value.join(",") : String(value),
          ),
        );
        requestUrl = endpoint.toString();
      }
      const response = await fetch(requestUrl, {
        method,
        headers: requestHeaders,
        body:
          method === "GET"
            ? undefined
            : body
              ? JSON.stringify(parsedBody)
              : undefined,
        signal: controller.signal,
      });
      const responseText = await response.text();
      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });
      setResult({
        status: response.status,
        statusText: response.statusText,
        duration: Math.round(performance.now() - started),
        size: new Blob([responseText]).size,
        headers: responseHeaders,
        body: responseText,
        ok: response.ok,
      });
    } catch (caught) {
      const message =
        caught instanceof Error && caught.name === "AbortError"
          ? "Yêu cầu quá thời gian (30 giây)."
          : "Không thể kết nối. Kiểm tra URL, mạng và CORS của API đích.";
      setError(message);
    } finally {
      window.clearTimeout(timeout);
      setLoading(false);
      scrollToResponse();
    }
  }

  function simulateResponse() {
    const isInvoiceResponse = template === "invoice";
    const responseDate = (date: Date) =>
      `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
    const now = new Date();
    const currentDate = responseDate(now);
    const pattern = invoice.pattern.trim().toUpperCase();
    const serial = invoice.serial.trim() || "SERIAL_SELECTED_BY_API";
    const simulatedInvoices = (
      template === "invoice" ? htmlInvoices : invoices
    ).map((invoice) => {
      const invoiceTotals = calculateInvoice(invoice);
      const products = invoice.products.map((product, index) => {
        const values = calculateProduct(product);
        const feature =
          product.feature ||
          (values.amount < 0 ? "3" : values.amount === 0 ? "4" : "1");
        const isDiscount = feature === "3";
        return {
          No: index + 1,
          ProdName: product.name,
          ProdPrice: product.price,
          Feature: Number(feature),
          ProdQuantity: product.quantity,
          ProdUnit: product.unit,
          VATRate: product.vat,
          ...(product.vat === -3 && product.vatRateOther !== ""
            ? { VATRateOther: Number(product.vatRateOther) }
            : {}),
          Discount: product.discount,
          VATAmount: isDiscount
            ? -Math.abs(values.vatAmount)
            : values.vatAmount,
          DiscountAmount: product.discountAmount,
          Amount: isDiscount ? -Math.abs(values.amount) : values.amount,
          ProdType: 1,
          IsSum: false,
          ...(product.code ? { Code: product.code } : {}),
          Total: isDiscount ? -Math.abs(values.total) : values.total,
        };
      });
      return {
        InvoiceStatus: 0,
        Buyer: invoice.buyer,
        TaxAmount: invoiceTotals.vat,
        Type: 0,
        Products: products,
        Pattern: pattern,
        Serial: serial,
        No: "0",
        Ikey: invoice.ikey,
        ArisingDate: invoice.date
          ? invoice.date.split("-").reverse().join("/")
          : currentDate,
        IssueDate: currentDate,
        CustomerName: invoice.customer,
        CustomerAddress: invoice.address,
        CustomerCode:
          invoice.customerCode.trim() || invoice.tax.replace(/\s/g, ""),
        CustomerTaxCode: invoice.tax.replace(/\s/g, ""),
        Total: invoiceTotals.total,
        Amount: invoiceTotals.amount,
        LookupCode: invoice.fkey || "FKEY_GENERATED_BY_API",
        ModifiedDate: `${currentDate} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`,
        IsSentTCTSummary: false,
        TCTCheckStatus: "Chưa gửi thuế",
        ...(invoice.taxAuthorityCode
          ? { TaxAuthorityCode: invoice.taxAuthorityCode }
          : {}),
        ...(invoice.identification
          ? { CusIdentification: invoice.identification }
          : {}),
        ...(invoice.budgetaryRelationshipCode
          ? { BudgetaryRelationshipCode: invoice.budgetaryRelationshipCode }
          : {}),
        ...(invoice.passportNo ? { PassportNo: invoice.passportNo } : {}),
        ...(invoice.storeCode ? { StoreCode: invoice.storeCode } : {}),
        ...(invoice.storeName ? { StoreName: invoice.storeName } : {}),
        ...(invoice.provinceCode ? { ProvinceCode: invoice.provinceCode } : {}),
        ...(invoice.provinceName ? { ProvinceName: invoice.provinceName } : {}),
        ...(invoice.communeCode ? { CommuneCode: invoice.communeCode } : {}),
        ...(invoice.communeName ? { CommuneName: invoice.communeName } : {}),
      };
    });
    const responseData = isInvoiceResponse
      ? {
          Status: 2,
          Message: "Ok",
          ErrorCode: 0,
          Data: {
            Pattern: pattern,
            Serial: serial,
            Ikeys: invoices.map((row) => row.ikey),
            Invoices: simulatedInvoices,
          },
        }
      : {
          success: true,
          message: "Response mẫu — request chưa được gửi tới API.",
          data: {
            method,
            endpoint: `${domain.replace(/\/+$/, "")}${apiPath}`,
            accepted: true,
          },
        };
    const responseBody = JSON.stringify(responseData, null, 2);
    setError("");
    setResult({
      status: 200,
      statusText: "OK · Mô phỏng",
      duration: 0,
      size: new Blob([responseBody]).size,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "x-request-mode": "simulation",
      },
      body: responseBody,
      ok: true,
      simulated: true,
    });
  }

  function updateProduct(index: number, field: string, value: string) {
    setInvoice((current) => ({
      ...current,
      products: current.products.map((product, i) =>
        i === index
          ? {
              ...product,
              ...(field === "feature" && value !== "5" ? { extra: "" } : {}),
              [field]: [
                "quantity",
                "price",
                "vat",
                "discountAmount",
                "discount",
              ].includes(field)
                ? Number(value)
                : value,
            }
          : product,
      ),
    }));
  }
  function addProduct() {
    setInvoice((current) => ({
      ...current,
      products: [
        ...current.products,
        {
          ...initialInvoice.products[0],
          code: "",
          name: "",
          unit: "Cái",
          feature: "1",
          quantity: 1,
          price: 0,
          vat: -1,
          discountAmount: 0,
          extra: "",
        },
      ],
    }));
  }

  return (
    <main
      className="sandbox-shell"
      data-theme={theme}
      data-sidebar-open={sidebarOpen}
    >
      <aside id="sandbox-sidebar" className="sidebar" hidden={!sidebarOpen}>
        <a href="#workspace" className="brand">
          <Image
            className="brand-logo"
            src="/logo-easy.png"
            alt="EasyInvoice"
            width={824}
            height={129}
          />
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <button className="workspace-switch">
          <span className="workspace-avatar">D</span>
          <span className="workspace-copy">
            <strong>Softdreams</strong>
            <small>Free plan</small>
          </span>
          <ChevronDown size={14} />
        </button>
        <div className="side-section">
          <div className="side-heading">SANDBOX</div>
          <button
            className="side-link selected"
            aria-current="page"
            onClick={() => setWorkspaceView("request")}
          >
            <Braces size={16} /> API Request <span className="side-dot" />
          </button>
          <button className="side-link" title="Tính năng đang được chuẩn bị">
            <Clock3 size={16} /> Lịch sử <span className="soon-tag">soon</span>
          </button>
        </div>
        <div className="sidebar-bottom">
          <div className="status-card">
            <span className="live-pulse" /> Môi trường an toàn{" "}
            <Help>
              Yêu cầu được gửi trực tiếp từ trình duyệt của bạn tới endpoint đã
              cấu hình.
            </Help>
            <p>Thông tin xác thực chỉ tồn tại trong phiên hiện tại.</p>
          </div>
          <button className="profile">
            <span className="profile-avatar">DH</span>
            <span>
              <b>Developer</b>
              <small>dev@workspace.io</small>
            </span>
            <ChevronDown size={14} />
          </button>
        </div>
      </aside>

      <section className="workspace" id="workspace">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              type="button"
              className="icon-button sidebar-toggle"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-controls="sandbox-sidebar"
              aria-expanded={sidebarOpen}
              aria-label={
                sidebarOpen ? "Đóng menu bên trái" : "Mở menu bên trái"
              }
              title={sidebarOpen ? "Đóng menu bên trái" : "Mở menu bên trái"}
            >
              {sidebarOpen ? (
                <PanelLeftClose size={18} />
              ) : (
                <PanelLeftOpen size={18} />
              )}
            </button>
            <span>Workspace</span>
            <span className="crumb-slash">/</span>
            <strong>API Request</strong>
          </div>
          <div className="top-actions">
            <span className="environment">
              <span className="live-pulse" /> SANDBOX
            </span>
            <button
              className="icon-button theme-toggle"
              type="button"
              onClick={() =>
                setTheme((current) => (current === "light" ? "dark" : "light"))
              }
              title={
                theme === "light" ? "Bật giao diện tối" : "Bật giao diện sáng"
              }
              aria-label={
                theme === "light" ? "Bật giao diện tối" : "Bật giao diện sáng"
              }
            >
              {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
            </button>
            <button
              className="icon-button"
              title="Tài liệu"
              aria-label="Tài liệu"
            >
              <CircleHelp size={17} />
            </button>
            <span className="avatar-small">DH</span>
          </div>
        </header>

        <nav
          className="request-workspace-tabs"
          role="tablist"
          aria-label="API Request"
        >
          <button
            id="request-workspace-tab-request"
            role="tab"
            aria-selected={workspaceView === "request"}
            aria-controls="request-workspace-panel-request"
            onClick={() => setWorkspaceView("request")}
          >
            <Braces size={16} aria-hidden="true" />
            API Request
          </button>
          {template !== "cancel-invoice" && (
            <button
              id="request-workspace-tab-xml"
              role="tab"
              aria-selected={workspaceView === "xml"}
              aria-controls="request-workspace-panel-xml"
              onClick={() => setWorkspaceView("xml")}
            >
              <FileSearch size={16} aria-hidden="true" />
              Kiểm tra XML
            </button>
          )}
        </nav>
        {template !== "cancel-invoice" && (
          <div
            id="request-workspace-panel-xml"
            role="tabpanel"
            aria-labelledby="request-workspace-tab-xml"
            className="content xml-workspace"
            hidden={workspaceView !== "xml"}
          >
            <div className="section-top">
              <div>
                <h2>Kiểm tra XML hóa đơn</h2>
                <p>Dán XmlData và xem lỗi theo từng thẻ trước khi gửi API.</p>
              </div>
            </div>
            <XmlValidator
              currentXml={
                template === "replace-invoice"
                  ? (replacementPreview?.xml ?? "")
                  : template === "adjust-invoice"
                    ? (adjustmentPreview?.xml ?? "")
                    : template === "import-and-issue"
                      ? (issuePreview?.xml ?? "")
                      : xmlBody
              }
              currentRequest={
                template === "replace-invoice"
                  ? replacementPreview?.request
                  : template === "adjust-invoice"
                    ? adjustmentPreview?.request
                    : template === "import-and-issue"
                      ? issuePreview?.request
                      : body
              }
              currentContext={{
                api: template,
                originalDate:
                  template === "replace-invoice"
                    ? replacementPreview?.originalDate
                    : template === "adjust-invoice"
                      ? adjustmentPreview?.originalDate
                      : undefined,
                profile:
                  template === "replace-invoice" ||
                  template === "adjust-invoice" ||
                  template === "import-and-issue"
                    ? "tt78"
                    : invoice.profile,
                specialInvoice:
                  template === "replace-invoice"
                    ? replacementPreview?.specialInvoice
                    : template === "adjust-invoice"
                      ? adjustmentPreview?.specialInvoice
                      : template === "import-and-issue"
                        ? issuePreview?.specialInvoice
                        : invoice.specialInvoice,
                pattern:
                  template === "replace-invoice"
                    ? replacementPreview?.pattern
                    : template === "adjust-invoice"
                      ? adjustmentPreview?.pattern
                      : template === "import-and-issue"
                        ? issuePreview?.pattern
                        : invoice.pattern,
                serial:
                  template === "replace-invoice"
                    ? replacementPreview?.serial
                    : template === "adjust-invoice"
                      ? adjustmentPreview?.serial
                      : template === "import-and-issue"
                        ? issuePreview?.serial
                        : invoice.serial,
                vatMode:
                  template === "replace-invoice"
                    ? replacementPreview?.vatMode
                    : template === "adjust-invoice"
                      ? adjustmentPreview?.vatMode
                      : template === "import-and-issue"
                        ? issuePreview?.vatMode
                        : invoiceMode,
                vatModes:
                  template === "import-and-issue"
                    ? issuePreview?.vatModes
                    : template === "invoice"
                      ? invoiceModes
                      : undefined,
              }}
            />
          </div>
        )}
        <div
          id="request-workspace-panel-request"
          role="tabpanel"
          aria-labelledby="request-workspace-tab-request"
          className="content"
          hidden={workspaceView !== "request"}
        >
          {/* ── Template picker ── */}
          <section className="template-section">
            <div className="section-top">
              {/* <div>
                <h2>{template === "invoice" ? `API importInvoice — ${invoice.profile === "receipt" ? "Biên lai" : invoiceMode === "single" ? "Mẫu 1 · Hóa đơn GTGT một thuế suất" : "Hóa đơn nhiều thuế suất"}` : "Sandbox tích hợp API"}</h2>
                <p>
                  {template === "invoice" ? "Bản nháp, chưa ký số, chưa có số hóa đơn theo luồng thông thường. Tài liệu API: MaxBlockInv mặc định 5000, tùy cấu hình server; công cụ giới hạn 50 hóa đơn/gói." : "Chọn loại request, điền thông tin và gửi thử trực tiếp từ trình duyệt."}
                </p>
              </div> */}
              <div className="template-top-actions">
                {/* <span className={`method-badge-top ${method.toLowerCase()}`}>
                  {method}
                </span> */}
                {/* <label className="config-toggle-label">
                  <input
                    type="checkbox"
                    checked={showConfig}
                    onChange={(e) => setShowConfig(e.target.checked)}
                  />
                  <Settings size={12} />
                  Cấu hình endpoint
                </label> */}
                {/* <span className="template-count">{templates.length} APIs</span> */}
              </div>
            </div>
            <div
              className="api-picker-wrap"
              onBlur={(event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget as Node | null,
                  )
                )
                  setTemplateOpen(false);
              }}
              onKeyDown={handleTemplatePickerKeyDown}
            >
              <button
                ref={templateTriggerRef}
                className="api-picker"
                type="button"
                aria-label="Chọn loại API"
                aria-haspopup="listbox"
                aria-expanded={templateOpen}
                aria-controls="api-template-options"
                onClick={() => setTemplateOpen((open) => !open)}
              >
                <span className="api-picker-icon">
                  <Braces size={16} />
                </span>
                <span className="api-picker-label">
                  {selectedTemplate.name} · {selectedTemplate.path}
                </span>
                <ChevronDown
                  className={`api-picker-chevron ${templateOpen ? "open" : ""}`}
                  size={16}
                />
              </button>
              {templateOpen && (
                <div
                  id="api-template-options"
                  className="api-picker-options"
                  role="listbox"
                  aria-label="Các loại API"
                >
                  {templates.map(({ id, name, path }, index) => (
                    <button
                      key={id}
                      ref={(option) => {
                        templateOptionRefs.current[index] = option;
                      }}
                      type="button"
                      role="option"
                      aria-selected={template === id}
                      tabIndex={template === id ? 0 : -1}
                      className={`api-option ${template === id ? "active" : ""}`}
                      onClick={() => {
                        changeTemplate(id);
                        setTemplateOpen(false);
                        templateTriggerRef.current?.focus();
                      }}
                    >
                      <span className="api-option-icon">
                        <Braces size={15} />
                      </span>
                      <span className="api-option-meta">
                        <strong>{name}</strong>
                        <small>{path}</small>
                      </span>
                      {template === id && (
                        <Check
                          className="api-option-check"
                          size={16}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Full-width setup above the input and request columns. */}
          {template === "cancel-invoice" ? (
            <CancelInvoiceSandbox
              domain={domain}
              strips={invoiceStrips}
              registeredTemplates={registeredTemplates}
              stripsLoading={stripsLoading}
              stripsError={stripsError}
            />
          ) : template === "replace-invoice" ? (
            <ReplacementSandbox
              domain={domain}
              onPreview={setReplacementPreview}
              setup={{
                strips: invoiceStrips,
                registeredTemplates,
                stripsLoading,
                stripsError,
              }}
            />
          ) : template === "adjust-invoice" ? (
            <AdjustmentSandbox
              domain={domain}
              onPreview={setAdjustmentPreview}
              strips={invoiceStrips}
              registeredTemplates={registeredTemplates}
              stripsLoading={stripsLoading}
              stripsError={stripsError}
            />
          ) : template === "import-and-issue" ? (
            <ImportAndIssueSandbox
              domain={domain}
              onPreview={setIssuePreview}
              strips={invoiceStrips}
              registeredTemplates={registeredTemplates}
              stripsLoading={stripsLoading}
              stripsError={stripsError}
            />
          ) : (
            <div className="builder-layout-v2 builder-split">
              {template === "invoice" && (
                <fieldset className="invoice-setup-panel" disabled={loading}>
                  <InvoiceSetupWizard
                    rangeType={setupRangeType}
                    strips={filteredStrips}
                    rangeCounts={rangeCounts}
                    registeredTemplates={registeredTemplates}
                    tenant={new URL(domain).hostname.replace(
                      /\.softdreams\.vn$/,
                      "",
                    )}
                    templateLoading={templateLoading}
                    showAllPatterns={showAllPatterns}
                    onShowAllPatternsChange={(next) => {
                      setShowAllPatterns(next);
                      if (
                        !next &&
                        selectedStrip &&
                        !stripIsInUse(selectedStrip)
                      ) {
                        setSelectedStripKey("");
                        setInvoiceSetupComplete(false);
                      }
                    }}
                    selectedStripKey={selectedStripKey}
                    selectedStrip={selectedStrip}
                    registeredTemplate={registeredTemplate}
                    templateDetail={templateDetail}
                    loading={stripsLoading}
                    error={stripsError}
                    mode={invoiceMode}
                    complete={invoiceSetupComplete}
                    onRangeTypeChange={(next) => {
                      setSetupRangeType(next);
                      setSelectedStripKey("");
                      setInvoiceSetupComplete(false);
                    }}
                    onStripChange={(next) => {
                      setTemplateDetail(null);
                      setVatModeChosen(false);
                      setSelectedStripKey(next);
                      setInvoiceSetupComplete(false);
                    }}
                    onModeChange={(next) => {
                      setVatModeChosen(true);
                      if (next !== invoiceMode) {
                        setInvoiceMode(next);
                        setInvoiceSetupComplete(false);
                      }
                    }}
                    onContinue={() => {
                      if (
                        !selectedStrip ||
                        !setupRangeType ||
                        stripFormIssue(selectedStrip)
                      )
                        return;
                      setVatModeChosen(true);
                      setInvoiceSetupComplete(true);
                      requestAnimationFrame(() =>
                        document
                          .getElementById("invoice-editor")
                          ?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          }),
                      );
                    }}
                  />
                </fieldset>
              )}

              {/* LEFT — Invoice / form data */}
              <section
                hidden={!invoiceFormVisible}
                className={`form-panel${!invoiceFormVisible ? " setup-only" : ""}`}
                {...makeFormPanelProps(
                  template === "invoice" ? selectedInvoice : 0,
                )}
              >
                {invoiceFormVisible && template !== "invoice" && (
                  <div className="card-heading">
                    {template !== "invoice" && (
                      <div className="card-title">
                        <span className="step-number">01</span>
                        <div>
                          <h2>Thông tin điều chỉnh hóa đơn</h2>
                          <p>
                            Thông tin hóa đơn gốc, lý do và hóa đơn điều chỉnh.
                          </p>
                        </div>
                      </div>
                    )}
                    {invoiceFormVisible && (
                      <div className="editor-actions">
                        <button
                          className="subtle-button clear-button"
                          disabled={loading}
                          onClick={clearForm}
                        >
                          <Trash2 size={14} /> Xóa hết
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <fieldset className="invoice-form-fields" disabled={loading}>
                  {isInvoice ? (
                    <InvoiceValidationContext.Provider
                      value={invoiceIssuesByField}
                    >
                      <>
                        {template !== "invoice" && (
                          <InvoiceOptions
                            value={invoice}
                            onChange={setInvoice}
                            issues={formIssues}
                          />
                        )}
                        {template === "invoice" && (
                          <>
                            {invoiceFormVisible && (
                              <div>
                                <div id="invoice-editor">
                                  <InvoiceBatchManager
                                    count={invoices.length}
                                    selected={selectedInvoice}
                                    issueCounts={batchIssues.map(
                                      (rows) => rows.length,
                                    )}
                                    options={invoiceListOptions}
                                    filter={invoiceListFilter}
                                    onFilterChange={changeInvoiceListFilter}
                                    onSelect={selectInvoice}
                                    onAdd={addInvoice}
                                    onRemove={removeInvoice}
                                    disabled={loading}
                                    headerActions={<div className="editor-actions">
                                      <button type="button" className="subtle-button" disabled={loading} onClick={() => {
                                        setInvoice(applyInvoiceRange({
                                          ...structuredClone(initialInvoice),
                                          amountOverride: String(calculateInvoice(initialInvoice).amount),
                                          ...Object.fromEntries(SHARED_INVOICE_FIELDS.map(key => [key, invoice[key]])),
                                          ikey: createInvoiceIkey(),
                                        }, invoice.specialInvoice));
                                        setInvoiceMode(selectedStrip ? (stripVatMode(selectedStrip) ?? invoiceMode) : "single");
                                      }}><WandSparkles size={14} /> Điền mẫu</button>
                                      <button type="button" className="subtle-button clear-button" disabled={loading} onClick={clearForm}><Trash2 size={14} /> Xóa hết</button>
                                    </div>}
                                  />
                                </div>
                              </div>
                            )}
                          </>
                        )}
                        {template !== "invoice" && formIssues.length > 0 && (
                          <details className="invoice-form-issues" open>
                            <summary>
                              {formIssues.length} trường cần kiểm tra trước khi
                              gửi
                            </summary>
                            <ul>
                              {formIssues.map((issue, index) => (
                                <li key={index}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const field = document.getElementById(
                                        `invoice-field-${encodeURIComponent(issue.field)}`,
                                      );
                                      let section = field?.closest("details");
                                      while (section) {
                                        section.open = true;
                                        section =
                                          section.parentElement?.closest(
                                            "details",
                                          ) ?? null;
                                      }
                                      field?.scrollIntoView({
                                        behavior: "smooth",
                                        block: "center",
                                      });
                                      field
                                        ?.querySelector<HTMLElement>(
                                          'input:not([type="hidden"]), textarea, .styled-select-trigger, .date-picker-trigger',
                                        )
                                        ?.focus({ preventScroll: true });
                                    }}
                                  >
                                    <code>{issue.field}</code>: {issue.message}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                        {template === "invoice" ? (
                          invoiceFormVisible && (
                            <ImportInvoiceForm
                              key={selectedInvoice}
                              value={invoice}
                              onChange={setInvoice}
                              issues={formIssues}
                              explanation={
                                explanation?.invoiceIndex === selectedInvoice
                                  ? explanation
                                  : null
                              }
                              mode={invoiceMode}
                            />
                          )
                        ) : (
                          <>
                            <section
                              className="tax-mode-section"
                              aria-label="Thiết lập mẫu thuế"
                              style={{ marginTop: 14 }}
                            >
                              <div className="tax-mode-header">
                                <strong>Mẫu thuế</strong>
                                <span>
                                  {invoiceMode === "multi"
                                    ? "VAT riêng mỗi dòng hàng"
                                    : "Áp dụng 1 mức thuế cho toàn bộ"}
                                </span>
                                <div className="tax-mode-tabs">
                                  <button
                                    className={
                                      invoiceMode === "single" ? "active" : ""
                                    }
                                    onClick={() => {
                                      setInvoiceMode("single");
                                      setInvoice({
                                        ...invoice,
                                        products: invoice.products.map((p) => ({
                                          ...p,
                                          vat: invoice.vatRate,
                                          vatRateOther: invoice.vatRateOther,
                                        })),
                                      });
                                    }}
                                  >
                                    1 thuế
                                  </button>
                                  <button
                                    className={
                                      invoiceMode === "multi" ? "active" : ""
                                    }
                                    onClick={() => setInvoiceMode("multi")}
                                  >
                                    Nhiều thuế
                                  </button>
                                </div>
                              </div>
                              <Field label="VATRate · Hóa đơn" required>
                                <span className="gross-inline-help">
                                  <span>
                                    Gross nhóm{" "}
                                    {invoice.vatRate === -3
                                      ? "KHÁC"
                                      : VAT_RATES.find(
                                          ([rate]) => rate === invoice.vatRate,
                                        )?.[1].split(" · ")[0]}
                                  </span>
                                  <GrossHelp rate={invoice.vatRate} />
                                </span>
                                <StyledSelect
                                  value={invoice.vatRate}
                                  options={VAT_RATES.map(([rate, label]) => ({
                                    value: rate,
                                    label: `${rate} · ${label}`,
                                  }))}
                                  onChange={(next) => {
                                    const rate = Number(next);
                                    setInvoice({
                                      ...invoice,
                                      vatRate: rate,
                                      ...(invoiceMode === "single"
                                        ? {
                                            products: invoice.products.map(
                                              (p) => ({
                                                ...p,
                                                vat: rate,
                                                vatRateOther:
                                                  invoice.vatRateOther,
                                              }),
                                            ),
                                          }
                                        : {}),
                                    });
                                  }}
                                />
                              </Field>
                              {invoice.vatRate === -3 && (
                                <Field
                                  label="VATRateOther · Thuế suất khác"
                                  required
                                >
                                  <input
                                    type="number"
                                    min="0"
                                    max="99.99"
                                    step="0.01"
                                    value={invoice.vatRateOther}
                                    onChange={(e) =>
                                      setInvoice({
                                        ...invoice,
                                        vatRateOther: e.target.value,
                                        ...(invoiceMode === "single"
                                          ? {
                                              products: invoice.products.map(
                                                (p) => ({
                                                  ...p,
                                                  vatRateOther: e.target.value,
                                                }),
                                              ),
                                            }
                                          : {}),
                                      })
                                    }
                                  />
                                </Field>
                              )}
                            </section>

                            <div
                              className="form-grid"
                              style={{ marginTop: 16 }}
                            >
                              <h3 className="form-section-label">
                                Dải hóa đơn & khóa tích hợp
                              </h3>
                              <Field
                                validationField="pattern"
                                label="Pattern · Mẫu số / định danh dải"
                                help="Tự trim và viết hoa. Bỏ cả Pattern/Serial: API chọn dải khả dụng năm hiện tại; truyền một trường: API tìm theo trường đó."
                              >
                                <input
                                  value={invoice.pattern}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      pattern: e.target.value,
                                      ...(e.target.value
                                        .trim()
                                        .startsWith("2") || !invoice.extra
                                        ? {}
                                        : {
                                            extra: (() => {
                                              try {
                                                const extra = JSON.parse(
                                                  invoice.extra,
                                                );
                                                delete extra.CheckDiscount;
                                                return Object.keys(extra).length
                                                  ? JSON.stringify(
                                                      extra,
                                                      null,
                                                      2,
                                                    )
                                                  : "";
                                              } catch {
                                                return "";
                                              }
                                            })(),
                                          }),
                                    })
                                  }
                                  placeholder="1C26TAA"
                                />
                              </Field>
                              <Field
                                validationField="serial"
                                label="Serial · Ký hiệu"
                                help="Có thể để trống. Nếu truyền cùng Pattern thì hai giá trị phải khớp dải khả dụng."
                              >
                                <input
                                  value={invoice.serial}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      serial: e.target.value,
                                    })
                                  }
                                  placeholder="1"
                                />
                              </Field>
                              <Field
                                validationField="ikey"
                                label="Ikey · Khóa tích hợp"
                                required
                                help="Mã duy nhất nhận diện hóa đơn."
                              >
                                <input
                                  value={invoice.ikey}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      ikey: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <h3 className="form-section-label">
                                Thông tin người mua
                              </h3>
                              <Field
                                label="Mã khách hàng · CusCode"
                                xmlTag="CusCode"
                              >
                                <input
                                  value={invoice.customerCode}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      customerCode: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <Field
                                label="Người mua · Buyer"
                                xmlTag="Buyer"
                                required={!invoice.customer.trim()}
                                help="Ít nhất một trong Buyer/CusName phải có giá trị. Buyer tối đa 100 ký tự."
                              >
                                <input
                                  value={invoice.buyer}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      buyer: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <Field
                                label="Tên khách hàng · CusName"
                                xmlTag="CusName"
                                required={
                                  !!invoice.tax.trim() ||
                                  !invoice.buyer.trim() ||
                                  invoice.specialInvoice === "1"
                                }
                              >
                                <input
                                  value={invoice.customer}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      customer: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <Field
                                label="Mã số thuế · CusTaxCode"
                                xmlTag="CusTaxCode"
                                required={invoice.specialInvoice === "1"}
                                help="10 số hoặc 12 số; khoảng trắng được bỏ khi gửi."
                              >
                                <input
                                  value={invoice.tax}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      tax: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <Field
                                label="Địa chỉ · CusAddress"
                                xmlTag="CusAddress"
                                required={
                                  !!invoice.tax.trim() ||
                                  invoice.specialInvoice === "1"
                                }
                              >
                                <input
                                  value={invoice.address}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      address: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <Field
                                label="Hình thức thanh toán"
                                xmlTag="PaymentMethod"
                                required
                                help="PaymentMethod: chuỗi tự do tối đa 50 ký tự, ví dụ TM, CK hoặc TM/CK."
                              >
                                <input
                                  list="payment-methods"
                                  maxLength={50}
                                  value={invoice.payment}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      payment: e.target.value,
                                    })
                                  }
                                />
                                <datalist id="payment-methods">
                                  <option value="TM" />
                                  <option value="CK" />
                                  <option value="TM/CK" />
                                </datalist>
                              </Field>
                              <Field
                                label="Số điện thoại · CusPhone"
                                xmlTag="CusPhone"
                                required={invoice.specialInvoice === "1"}
                              >
                                <input
                                  value={invoice.phone}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      phone: e.target.value,
                                    })
                                  }
                                  placeholder="0901234567"
                                />
                              </Field>
                              <Field
                                label="Email nhận thông báo"
                                xmlTag="Email"
                              >
                                <input
                                  type="text"
                                  value={invoice.email}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      email: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <Field
                                label="CCCD · CusIdentification"
                                xmlTag="CusIdentification"
                              >
                                <input
                                  value={invoice.identification}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      identification: e.target.value,
                                    })
                                  }
                                  placeholder="091307006293"
                                />
                              </Field>
                              <h3 className="form-section-label">
                                Ngày hóa đơn & bảng kê
                              </h3>
                              <Field
                                label="Ngày phát sinh · ArisingDate"
                                xmlTag="ArisingDate"
                                required
                                help="Để trống: API dùng ngày hiện tại. Năm phải trùng Pattern; gửi XML dd/MM/yyyy."
                              >
                                <DateInput
                                  value={invoice.date}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      date: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Số phụ lục · ListAttachNum">
                                <input
                                  value={invoice.listAttachNum}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      listAttachNum: e.target.value,
                                    })
                                  }
                                  placeholder="BK-CKTM-001"
                                />
                              </Field>
                              <Field label="Ngày phụ lục · ListAttachDate">
                                <DateInput
                                  value={invoice.listAttachDate}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      listAttachDate: e.target.value,
                                    })
                                  }
                                />
                              </Field>
                              <section
                                className="business-location-group"
                                aria-labelledby="business-location-heading"
                              >
                                <h3
                                  className="form-section-label"
                                  id="business-location-heading"
                                >
                                  Địa điểm kinh doanh
                                </h3>
                                <div className="form-grid">
                                  <Field label="Mã địa điểm kinh doanh · LocationCode">
                                    <input
                                      value={invoice.locationCode}
                                      onChange={(e) =>
                                        setInvoice({
                                          ...invoice,
                                          locationCode: e.target.value,
                                        })
                                      }
                                      placeholder="Mã địa điểm (tối đa 5 ký tự)"
                                    />
                                  </Field>
                                  <Field
                                    label="Tên địa điểm kinh doanh · LocationName"
                                    help="Tối đa 400 ký tự. Theo tài liệu code hiện tại, LocationName chỉ được lưu khi có LocationCode."
                                  >
                                    <input
                                      value={invoice.locationName}
                                      onChange={(e) =>
                                        setInvoice({
                                          ...invoice,
                                          locationName: e.target.value,
                                        })
                                      }
                                      placeholder="Tên địa điểm kinh doanh"
                                    />
                                  </Field>
                                  <Field label="Địa chỉ địa điểm kinh doanh · LocationAddress">
                                    <input
                                      value={invoice.locationAddress}
                                      onChange={(e) =>
                                        setInvoice({
                                          ...invoice,
                                          locationAddress: e.target.value,
                                        })
                                      }
                                    />
                                  </Field>
                                </div>
                              </section>
                              <h3 className="form-section-label">
                                Thông tin bổ sung
                              </h3>
                              <Field
                                label="AmountInWords · Số tiền bằng chữ"
                                labelBreakAt="AmountInWords ·"
                                required={invoice.profile !== "receipt"}
                                help="Thẻ XML luôn có; form yêu cầu nhập cho TT78, trừ cấu hình cleaner của API có thể sinh tự động."
                              >
                                <input
                                  value={invoice.amountInWords}
                                  onChange={(e) =>
                                    setInvoice({
                                      ...invoice,
                                      amountInWords: e.target.value,
                                    })
                                  }
                                  placeholder="Một triệu đồng"
                                />
                              </Field>
                              {(
                                [
                                  ["fkey", "Fkey · Khóa tham chiếu"],
                                  ["bankName", "CusBankName · Ngân hàng"],
                                  ["bankNo", "CusBankNo · Số tài khoản"],
                                  [
                                    "customerEmails",
                                    "CusEmails · Danh sách email",
                                  ],
                                  ["emailCC", "EmailCC · Email CC"],
                                  ["passportNo", "PassportNo · Hộ chiếu"],
                                  ["storeCode", "StoreCode · Mã cửa hàng"],
                                  ["storeName", "StoreName · Tên cửa hàng"],
                                  ["provinceCode", "ProvinceCode · Mã tỉnh"],
                                  ["provinceName", "ProvinceName · Tên tỉnh"],
                                  ["communeCode", "CommuneCode · Mã xã/phường"],
                                  [
                                    "communeName",
                                    "CommuneName · Tên xã/phường",
                                  ],
                                  ["exchangeRate", "ExchangeRate · Tỷ giá"],
                                  ["currency", "CurrencyUnit · Tiền tệ"],
                                ] as const
                              ).map(([key, label]) => (
                                <Field
                                  key={key}
                                  validationField={key}
                                  label={label}
                                  required={
                                    (key === "currency" &&
                                      invoice.profile !== "receipt") ||
                                    ([
                                      "provinceCode",
                                      "provinceName",
                                      "communeCode",
                                      "communeName",
                                    ].includes(key) &&
                                      invoice.specialInvoice === "1")
                                  }
                                >
                                  <input
                                    maxLength={INVOICE_LIMITS[key]}
                                    value={invoice[key]}
                                    onChange={(event) =>
                                      setInvoice({
                                        ...invoice,
                                        [key]: event.target.value,
                                      })
                                    }
                                  />
                                </Field>
                              ))}
                            </div>

                            <InvoiceAdvanced
                              value={invoice}
                              onChange={setInvoice}
                              issues={formIssues}
                            />
                            <div
                              className="product-list"
                              id="invoice-field-products"
                            >
                              <div className="product-heading">
                                <div>
                                  <strong>Hàng hóa, dịch vụ</strong>
                                  <span>
                                    {invoice.products.length} dòng ·{" "}
                                    {invoiceMode === "multi"
                                      ? "VAT riêng mỗi dòng"
                                      : `VAT ${VAT_RATES.find(([rate]) => rate === invoice.vatRate)?.[1]} · tất cả`}
                                  </span>
                                </div>
                                <button
                                  className="subtle-button"
                                  onClick={addProduct}
                                >
                                  <Plus size={14} /> Thêm dòng
                                </button>
                              </div>
                              {invoice.products.map((product, index) => (
                                <div className="product-row" key={index}>
                                  <Field
                                    validationField={`products[${index}].code`}
                                    xmlTag="Code"
                                    label="Mã sản phẩm"
                                    help="Tùy chọn; nếu API có AutoMapProduct thì cần đúng mã danh mục."
                                  >
                                    <input
                                      value={product.code}
                                      onChange={(e) =>
                                        updateProduct(
                                          index,
                                          "code",
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </Field>
                                  <Field
                                    validationField={`products[${index}].name`}
                                    xmlTag="ProdName"
                                    label="Tên sản phẩm"
                                    required
                                  >
                                    <input
                                      value={product.name}
                                      onChange={(e) =>
                                        updateProduct(
                                          index,
                                          "name",
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </Field>
                                  <Field
                                    validationField={`products[${index}].unit`}
                                    xmlTag="ProdUnit"
                                    label="Đơn vị tính"
                                  >
                                    <input
                                      value={product.unit}
                                      onChange={(e) =>
                                        updateProduct(
                                          index,
                                          "unit",
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </Field>
                                  <Field
                                    validationField={`products[${index}].feature`}
                                    label="Loại · Feature"
                                    required
                                  >
                                    <StyledSelect
                                      value={product.feature}
                                      onChange={(next) =>
                                        updateProduct(index, "feature", next)
                                      }
                                      options={[
                                        {
                                          value: "",
                                          label: "Tự suy theo Amount (kiểu cũ)",
                                        },
                                        ...FEATURES.map(([value, label]) => ({
                                          value,
                                          label: `${value} · ${label}`,
                                        })),
                                      ]}
                                    />
                                  </Field>
                                  <Field
                                    xmlTag="ProdQuantity"
                                    validationField={`products[${index}].quantity`}
                                    label="Số lượng"
                                  >
                                    <input
                                      type="number"
                                      step="any"
                                      value={product.quantity}
                                      onChange={(e) =>
                                        updateProduct(
                                          index,
                                          "quantity",
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </Field>
                                  <Field
                                    xmlTag="ProdPrice"
                                    validationField={`products[${index}].price`}
                                    label="Đơn giá"
                                  >
                                    <input
                                      type="number"
                                      step="any"
                                      value={product.price}
                                      onChange={(e) =>
                                        updateProduct(
                                          index,
                                          "price",
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </Field>
                                  {invoiceMode === "multi" && (
                                    <Field
                                      validationField={`products[${index}].vatRate`}
                                      xmlTag="VATRate"
                                      label="VAT"
                                      required
                                    >
                                      <StyledSelect
                                        value={product.vat}
                                        onChange={(next) =>
                                          updateProduct(index, "vat", next)
                                        }
                                        options={VAT_RATES.map(
                                          ([rate, label]) => ({
                                            value: rate,
                                            label: `${rate} · ${label}`,
                                          }),
                                        )}
                                      />
                                    </Field>
                                  )}
                                  <Field
                                    validationField={`products[${index}].discountAmount`}
                                    label="Giảm giá · DiscountAmount"
                                  >
                                    <input
                                      type="number"
                                      step="any"
                                      value={product.discountAmount}
                                      onChange={(e) =>
                                        updateProduct(
                                          index,
                                          "discountAmount",
                                          e.target.value,
                                        )
                                      }
                                    />
                                  </Field>
                                  {product.vat === -3 && (
                                    <Field
                                      validationField={`products[${index}].vatRateOther`}
                                      xmlTag="VATRateOther"
                                      label="VATRateOther · Thuế suất khác"
                                      required
                                    >
                                      <input
                                        type="number"
                                        min="0"
                                        max="99.99"
                                        step="0.01"
                                        value={product.vatRateOther}
                                        onChange={(e) =>
                                          updateProduct(
                                            index,
                                            "vatRateOther",
                                            e.target.value,
                                          )
                                        }
                                      />
                                    </Field>
                                  )}
                                  <details className="product-advanced">
                                    <summary>
                                      Tùy chọn dòng · Chiết khấu và số tiền nhập
                                      riêng
                                    </summary>
                                    <div className="form-grid">
                                      <Field
                                        validationField={`products[${index}].discount`}
                                        xmlTag="Discount"
                                        label="Discount · Tỷ lệ CK (%)"
                                      >
                                        <input
                                          type="number"
                                          max="100"
                                          step="any"
                                          value={product.discount}
                                          onChange={(e) =>
                                            updateProduct(
                                              index,
                                              "discount",
                                              e.target.value,
                                            )
                                          }
                                        />
                                      </Field>
                                      {(
                                        [
                                          [
                                            "totalOverride",
                                            "Total · Trước thuế",
                                          ],
                                          [
                                            "vatAmountOverride",
                                            "VATAmount · Tiền thuế",
                                          ],
                                          [
                                            "amountOverride",
                                            "Amount · Sau thuế",
                                          ],
                                        ] as const
                                      ).map(([key, label]) => (
                                        <Field
                                          key={key}
                                          validationField={`products[${index}].${key}`}
                                          label={label}
                                          help="Để trống: tính gợi ý từ SL × ĐG − DiscountAmount; có thể nhập riêng. API không kiểm tra khớp phép tính này."
                                        >
                                          <input
                                            type="number"
                                            step="any"
                                            value={product[key]}
                                            placeholder="Tự tính; có thể nhập riêng"
                                            onChange={(e) =>
                                              updateProduct(
                                                index,
                                                key,
                                                e.target.value,
                                              )
                                            }
                                          />
                                        </Field>
                                      ))}
                                    </div>
                                  </details>
                                  {product.feature === "5" &&
                                    invoice.specialInvoice !== "0" && (
                                      <div
                                        className="product-special-extra"
                                        data-xml-tag="Extra"
                                        data-xml-scope="product"
                                        data-xml-index={index}
                                      >
                                        <strong>
                                          Thông tin hàng hóa đặc trưng
                                        </strong>
                                        <SpecialExtraFields
                                          fieldPrefix={`products[${index}].extra`}
                                          issues={formIssues}
                                          type={invoice.specialInvoice}
                                          value={product.extra}
                                          onChange={(value) =>
                                            updateProduct(index, "extra", value)
                                          }
                                        />
                                      </div>
                                    )}
                                  {invoice.products.length > 1 && (
                                    <button
                                      className="remove-product"
                                      onClick={() =>
                                        setInvoice({
                                          ...invoice,
                                          products: invoice.products.filter(
                                            (_, i) => i !== index,
                                          ),
                                        })
                                      }
                                      aria-label="Xóa sản phẩm"
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>

                            <div className="invoice-summary">
                              <div className="invoice-summary-heading">
                                <strong>Tổng hợp hóa đơn</strong>
                                <span>
                                  Tự tính từ các dòng; có thể nhập số liệu tổng
                                  riêng nếu cần.
                                </span>
                              </div>
                              <Field label="DiscountAmount · Tổng chiết khấu">
                                <input
                                  type="number"
                                  step="any"
                                  value={invoice.discountAmount}
                                  onChange={(event) =>
                                    setInvoice({
                                      ...invoice,
                                      discountAmount: Number(
                                        event.target.value,
                                      ),
                                    })
                                  }
                                />
                              </Field>
                              <Field label="Total · Trước thuế">
                                <div className="money-input-wrap">
                                  <input
                                    aria-label="Total · Trước thuế"
                                    type="number"
                                    step="any"
                                    value={
                                      invoice.totalOverride === ""
                                        ? invoiceTotals.subtotal
                                        : invoice.totalOverride
                                    }
                                    onChange={(event) =>
                                      setInvoice({
                                        ...invoice,
                                        totalOverride: event.target.value,
                                      })
                                    }
                                  />
                                  <span>{invoice.currency}</span>
                                </div>
                              </Field>
                              <Field label="VATAmount · Tiền thuế">
                                <div className="money-input-wrap">
                                  <input
                                    aria-label="VATAmount · Tiền thuế"
                                    type="number"
                                    step="any"
                                    value={
                                      invoice.vatAmountOverride === ""
                                        ? invoiceTotals.calculatedVat
                                        : invoice.vatAmountOverride
                                    }
                                    onChange={(event) =>
                                      setInvoice({
                                        ...invoice,
                                        vatAmountOverride: event.target.value,
                                      })
                                    }
                                  />
                                  <span>{invoice.currency}</span>
                                </div>
                              </Field>
                              <Field label="Amount · Tổng thanh toán">
                                <div className="money-input-wrap">
                                  <input
                                    aria-label="Amount · Tổng thanh toán"
                                    type="number"
                                    step="any"
                                    value={
                                      invoice.amountOverride === ""
                                        ? invoiceTotals.amount
                                        : invoice.amountOverride
                                    }
                                    onChange={(event) =>
                                      setInvoice({
                                        ...invoice,
                                        amountOverride: event.target.value,
                                      })
                                    }
                                  />
                                  <span>{invoice.currency}</span>
                                </div>
                              </Field>
                              <p className="invoice-rule-note">
                                Mẫu hóa đơn gửi đủ bộ Gross theo thuế suất tương
                                ứng. Phép tính trên form là gợi ý; có thể nhập
                                số tiền riêng theo mẫu. Discount (%) không tự
                                thay DiscountAmount.
                              </p>
                            </div>
                          </>
                        )}
                      </>
                    </InvoiceValidationContext.Provider>
                  ) : null}
                </fieldset>
              </section>

              {/* RIGHT — Config + Body + Response */}
              <div
                className={`right-column${!invoiceFormVisible ? " setup-pending" : ""}`}
              >
                {!invoiceFormVisible ? (
                  <section
                    className="invoice-setup-preview"
                    aria-label="Chờ thiết lập hóa đơn"
                  >
                    <span className="invoice-setup-preview-icon">
                      <FileSearch size={30} aria-hidden="true" />
                    </span>
                    <span className="eyebrow">
                      THIẾT LẬP → NHẬP LIỆU → XEM TRƯỚC
                    </span>
                    <h3>Bắt đầu từ đúng dải hóa đơn</h3>
                    <p>
                      Hoàn tất lựa chọn bên trái, sau đó bấm tiếp tục để mở biểu
                      mẫu nhập hóa đơn.
                    </p>
                    <div>
                      <span>
                        <Check size={15} /> Thông tin khách hàng
                      </span>
                      <span>
                        <Check size={15} /> Hàng hóa và thuế suất
                      </span>
                      <span>
                        <Check size={15} /> Xem trước và gửi API
                      </span>
                    </div>
                  </section>
                ) : (
                  <>
                    {/* Config card — collapsible */}
                    {showConfig ? (
                      <section className="config-card">
                        <div className="card-heading">
                          <div className="card-title">
                            <span className="step-number">02</span>
                            <div>
                              <h2>Thiết lập request</h2>
                              <p>
                                Domain Softdreams cố định; path và method theo
                                API đã chọn
                              </p>
                            </div>
                          </div>
                          <span className="required-note">
                            <span>*</span> Bắt buộc
                          </span>
                        </div>

                        <div className="endpoint-row-new">
                          <div className="method-display">
                            <label className="field-label">Method</label>
                            <span
                              className={`method-badge-lg ${method.toLowerCase()}`}
                            >
                              {method}
                            </span>
                          </div>
                          <div className="url-field">
                            <label htmlFor="endpoint-domain">
                              Domain <span className="required-star">*</span>
                              <Help>
                                Domain được cố định. Đường dẫn và phương thức
                                được lấy theo loại API đang chọn.
                              </Help>
                            </label>
                            <input
                              id="endpoint-domain"
                              required
                              value={domain}
                              readOnly
                              placeholder="https://api.example.com"
                              spellCheck={false}
                            />
                            <div className="route-preview">
                              <span>PATH</span>
                              <code>{apiPath}</code>
                            </div>
                          </div>
                        </div>

                        <div className="config-grid">
                          {template === "invoice" ? (
                            <div className="config-field">
                              <label>Xác thực Softdreams</label>
                              <div className="auth-wrap">
                                <KeyRound size={15} />
                                <span>
                                  Authentication · Tự động trên server
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="config-field">
                              <label htmlFor="auth">
                                Phương thức xác thực{" "}
                                <Help>
                                  Credential được thêm vào header của API đang
                                  chọn.
                                </Help>
                              </label>
                              <div className="auth-wrap">
                                <KeyRound size={15} />
                                <select
                                  id="auth"
                                  value={auth}
                                  onChange={(event) =>
                                    setAuth(event.target.value as AuthType)
                                  }
                                >
                                  <option value="none">Không xác thực</option>
                                  <option value="bearer">Bearer token</option>
                                  <option value="basic">Basic auth</option>
                                  <option value="apikey">API key</option>
                                </select>
                              </div>
                            </div>
                          )}
                          {template !== "invoice" && auth !== "none" && (
                            <div className="config-field">
                              <label htmlFor="credential">
                                {auth === "apikey"
                                  ? "API key"
                                  : auth === "basic"
                                    ? "Username:password"
                                    : "Bearer token"}{" "}
                                <Help>
                                  Credential chỉ được sử dụng cho request đang
                                  gửi.
                                </Help>
                              </label>
                              <div className="secret-wrap">
                                <input
                                  id="credential"
                                  type={showSecret ? "text" : "password"}
                                  value={secret}
                                  onChange={(event) =>
                                    setSecret(event.target.value)
                                  }
                                  placeholder={
                                    auth === "basic"
                                      ? "username:password"
                                      : "Nhập credential"
                                  }
                                  autoComplete="off"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowSecret(!showSecret)}
                                  aria-label={
                                    showSecret
                                      ? "Ẩn credential"
                                      : "Hiện credential"
                                  }
                                >
                                  {showSecret ? (
                                    <EyeOff size={15} />
                                  ) : (
                                    <Eye size={15} />
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                          {template !== "invoice" && auth === "apikey" && (
                            <div className="config-field">
                              <label htmlFor="key-name">Tên header</label>
                              <input
                                id="key-name"
                                value={apiKeyName}
                                onChange={(event) =>
                                  setApiKeyName(event.target.value)
                                }
                              />
                            </div>
                          )}
                        </div>
                      </section>
                    ) : null}

                    {/* Request body preview */}
                    {template === "invoice" ? (
                      <InvoiceApiRequestPanel
                        api="invoice"
                        domain={domain}
                        body={{ ...JSON.parse(body), XmlData: displayXmlBody }}
                        sampleText=""
                        showSample={false}
                        invoiceCount={invoices.length}
                        focusedXml={focusedXml}
                        errorSelections={errorXmls}
                        activeSelection={activeXml}
                        onXmlSelection={(next) => {
                          selectInvoice(next.invoiceIndex);
                          setExplanation(next);
                          setFocusedXml(next);
                          requestAnimationFrame(() =>
                            focusXmlFormField(
                              document.querySelector<HTMLElement>(
                                ".form-panel",
                              ),
                              next,
                            ),
                          );
                        }}
                        warning=""
                        ariaLabel="Request preview"
                        requestAction={
                          <div className="request-send-action">
                            <button
                              type="button"
                              className="send-button"
                              onClick={sendRequest}
                              disabled={loading}
                              aria-label={`Gửi ${invoices.length} hóa đơn`}
                            >
                              <Play size={14} fill="currentColor" />
                              {loading ? "Đang gửi…" : "Gửi"}
                            </button>
                          </div>
                        }
                        preview={
                          <InvoiceLivePreview
                            value={invoice}
                            index={selectedInvoice}
                            mode={invoiceMode}
                            template={templateDetail}
                            loading={templateLoading}
                          />
                        }
                        notice={
                          <div className="request-validation-summary">
                            {(companySimulation.notValidate ||
                              companySimulation.skipVat8 ||
                              companySimulation.from ||
                              companySimulation.to ||
                              simulatedCompanyReport.pendingVat8) && (
                              <details
                                className="request-company-simulation"
                                open
                              >
                                <summary>
                                  Kết quả giả lập công ty · hóa đơn{" "}
                                  {selectedInvoice + 1}
                                </summary>
                                <p>
                                  Bỏ qua {simulatedCompanyReport.skipped} lỗi
                                  trường; còn{" "}
                                  {simulatedCompanyReport.issues.length} lỗi
                                  trong phạm vi mô phỏng. Gửi thật vẫn kiểm tra
                                  dữ liệu đầy đủ, không gửi các công tắc này.
                                </p>
                                {simulatedCompanyReport.pendingVat8 && (
                                  <p>
                                    Chưa đối chiếu thời hạn thuế 8% vì chưa có
                                    cấu hình CheckVat8 của hệ thống.
                                  </p>
                                )}
                                <ul>
                                  {simulatedCompanyReport.issues.map(
                                    (issue, index) => (
                                      <li key={index}>
                                        <code>{issue.field}</code>:{" "}
                                        {issue.message}
                                      </li>
                                    ),
                                  )}
                                </ul>
                              </details>
                            )}
                          </div>
                        }
                      />
                    ) : (
                      <section
                        className="response-card request-preview-card"
                        onClick={(event) => {
                          if (template !== "invoice") return;
                          const next = xmlSelectionFromClick(
                            event.target,
                            invoices.length,
                          );
                          if (!next) return;
                          selectInvoice(next.invoiceIndex);
                          setExplanation(next);
                          setFocusedXml(next);
                          requestAnimationFrame(() => {
                            focusXmlFormField(
                              document.querySelector<HTMLElement>(
                                ".form-panel",
                              ),
                              next,
                            );
                          });
                        }}
                      >
                        <div className="response-top">
                          <div className="card-title">
                            <span className="step-number">03</span>
                            <div>
                              <h2>Request mẫu (chỉ xem)</h2>
                              <RequestEndpoint api="invoice" domain={domain} />
                            </div>
                          </div>
                        </div>
                        <div
                          className="result-tabs"
                          role="tablist"
                          aria-label="Request preview"
                        >
                          <button
                            role="tab"
                            aria-selected={activeTab === "request"}
                            onClick={() => setActiveTab("request")}
                          >
                            Request đầy đủ
                          </button>
                          {isInvoice && (
                            <button
                              role="tab"
                              aria-selected={activeTab === "xml"}
                              onClick={() => setActiveTab("xml")}
                            >
                              {template === "invoice" ? "XmlData" : "XML"}
                            </button>
                          )}
                          {template === "invoice" && (
                            <button
                              role="tab"
                              aria-selected={activeTab === "invoice-preview"}
                              onClick={() => setActiveTab("invoice-preview")}
                            >
                              Hóa đơn xem trước
                            </button>
                          )}
                          <div className="result-spacer" />
                          {activeTab !== "invoice-preview" && (
                            <button
                              className="copy-button"
                              onClick={async () => {
                                await navigator.clipboard.writeText(
                                  activeTab === "xml"
                                    ? displayXmlBody
                                    : requestPreview,
                                );
                                setCopied(true);
                                window.setTimeout(() => setCopied(false), 1500);
                              }}
                            >
                              {copied ? (
                                <Check size={14} />
                              ) : (
                                <Copy size={14} />
                              )}
                              {copied ? "Đã sao chép" : "Sao chép"}
                            </button>
                          )}
                        </div>
                        {template === "invoice" && (
                          <div className="request-validation-summary">
                            {(companySimulation.notValidate ||
                              companySimulation.skipVat8 ||
                              companySimulation.from ||
                              companySimulation.to ||
                              simulatedCompanyReport.pendingVat8) && (
                              <details
                                className="request-company-simulation"
                                open
                              >
                                <summary>
                                  Kết quả giả lập công ty · hóa đơn{" "}
                                  {selectedInvoice + 1}
                                </summary>
                                <p>
                                  Bỏ qua {simulatedCompanyReport.skipped} lỗi
                                  trường; còn{" "}
                                  {simulatedCompanyReport.issues.length} lỗi
                                  trong phạm vi mô phỏng. Gửi thật vẫn kiểm tra
                                  dữ liệu đầy đủ, không gửi các công tắc này.
                                </p>
                                {simulatedCompanyReport.pendingVat8 && (
                                  <p>
                                    Chưa đối chiếu thời hạn thuế 8% vì chưa có
                                    cấu hình CheckVat8 của hệ thống.
                                  </p>
                                )}
                                <ul>
                                  {simulatedCompanyReport.issues.map(
                                    (issue, index) => (
                                      <li key={index}>
                                        <code>{issue.field}</code>:{" "}
                                        {issue.message}
                                      </li>
                                    ),
                                  )}
                                </ul>
                              </details>
                            )}
                          </div>
                        )}
                        {activeTab === "invoice-preview" &&
                        template === "invoice" ? (
                          <InvoiceLivePreview
                            value={invoice}
                            index={selectedInvoice}
                            mode={invoiceMode}
                            template={templateDetail}
                            loading={templateLoading}
                          />
                        ) : (
                          <pre className="request-preview">
                            {activeTab === "xml" ? (
                              <HighlightedXml
                                text={displayXmlBody}
                                selection={focusedXml}
                                errorSelections={errorXmls}
                                activeSelection={activeXml}
                              />
                            ) : (
                              <HighlightedJson
                                text={requestPreview}
                                highlightRanges={
                                  isInvoice
                                    ? findRawXmlHighlightRanges(
                                        requestPreview,
                                        displayXmlBody,
                                        focusedXml,
                                        errorXmls,
                                        activeXml,
                                      )
                                    : []
                                }
                                displayNewlinesRange={
                                  isInvoice
                                    ? findRawXmlValueRange(
                                        requestPreview,
                                        displayXmlBody,
                                      )
                                    : undefined
                                }
                              />
                            )}
                          </pre>
                        )}
                        <div className="response-footer">
                          <span>
                            <span className="live-pulse" /> Request preview{" "}
                          </span>
                          <span>
                            Tạo từ biểu mẫu phía trên <ArrowUpRight size={12} />
                          </span>
                        </div>
                      </section>
                    )}

                    {/* Response */}
                    <section
                      id="api-response"
                      className="response-card response-only"
                    >
                      <div className="response-top">
                        <div className="card-title">
                          <span className="step-number">04</span>
                          <div>
                            <h2>Response</h2>
                            <p>Kết quả trả về từ API sau khi gửi request</p>
                          </div>
                        </div>
                        <div className="response-controls">
                          <button
                            className="subtle-button simulate-button"
                            type="button"
                            onClick={simulateResponse}
                            disabled={loading}
                          >
                            <Sparkles size={13} />
                            Tạo response mẫu
                          </button>
                          <div className="result-meta">
                            {result && (
                              <>
                                <span
                                  className={`result-status ${result.ok ? "success" : "failed"}`}
                                >
                                  {result.status} {result.statusText}
                                </span>
                                <span>
                                  <Clock3 size={13} /> {result.duration} ms
                                </span>
                                <span>{formatBytes(result.size)}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <ResponsePanel
                        result={result}
                        error={error}
                        loading={loading}
                      />
                      <div className="response-footer">
                        <span>
                          <span className="live-pulse" />{" "}
                          {result?.simulated
                            ? "Response mô phỏng"
                            : result
                              ? "Yêu cầu hoàn tất"
                              : "Đang chờ request"}
                        </span>
                        <span>
                          Kết quả phản hồi từ API <ArrowUpRight size={12} />
                        </span>
                      </div>
                    </section>
                  </>
                )}
              </div>
            </div>
          )}
          <footer className="page-footer">
            <span>
              EasyInvoice <span className="footer-dot">·</span> API testing
              workspace
            </span>
            <span>Import hóa đơn · Softdreams test · Xác thực tự động</span>
          </footer>
        </div>
      </section>
      {template === "invoice" &&
        invoiceFormVisible &&
        workspaceView === "request" && (
          <InvoiceIssuesPopup
            selectedIndex={selectedInvoice}
            groups={invoices.map((row, index) => ({
              index,
              customer: row.customer || row.buyer,
              issues: batchIssues[index],
            }))}
            onSelectIssue={focusInvoiceIssue}
          />
        )}
    </main>
  );
}

const FIELD_ISSUE_LABELS: Array<[string, string]> = [
  ["VATRate · Hóa đơn", "vatRate"],
  ["VATRateOther · Thuế suất khác", "vatRateOther"],
  ["Hình thức thanh toán", "payment"],
  ["Mã khách hàng · CusCode", "customerCode"],
  ["Người mua · Buyer", "buyer"],
  ["Tên khách hàng · CusName", "customer"],
  ["Mã số thuế · CusTaxCode", "tax"],
  ["Địa chỉ · CusAddress", "address"],
  ["Số điện thoại · CusPhone", "phone"],
  ["Email nhận thông báo", "customerEmails"],
  ["CCCD · CusIdentification", "identification"],
  ["Ngày phát sinh · ArisingDate", "date"],
  ["Số phụ lục · ListAttachNum", "listAttachNum"],
  ["Ngày phụ lục · ListAttachDate", "listAttachDate"],
  ["Mã địa điểm kinh doanh · LocationCode", "locationCode"],
  ["Tên địa điểm kinh doanh · LocationName", "locationName"],
  ["Địa chỉ địa điểm · LocationAddress", "locationAddress"],
  ["Ghi chú · Extra", "extra"],
  ["AmountInWords · Số tiền bằng chữ", "amountInWords"],
  ["Discount · Tỷ lệ", "discount"],
  ["DiscountAmount · Tổng chiết khấu", "discountAmount"],
  ["Total · Trước thuế", "totalOverride"],
  ["VATAmount · Tiền thuế", "vatAmountOverride"],
  ["Amount · Tổng thanh toán", "amountOverride"],
];

function Field({
  label,
  help,
  required = false,
  validationField,
  xmlTag,
  xmlScope,
  xmlIndex,
  labelBreakAt,
  children,
}: {
  label: string;
  help?: string;
  required?: boolean;
  validationField?: string;
  xmlTag?: string | null;
  xmlScope?: XmlScope;
  xmlIndex?: number;
  labelBreakAt?: string;
  children: React.ReactNode;
}) {
  const validationIssues = useContext(InvoiceValidationContext);
  const issueField =
    validationField ??
    FIELD_ISSUE_LABELS.find(([prefix]) => label.startsWith(prefix))?.[1];
  const messages = issueField ? (validationIssues.get(issueField) ?? []) : [];
  const derivedTag =
    xmlTag === null ? undefined : (xmlTag ?? resolveXmlTag(label));
  const productIndex = validationField?.match(/^products\[(\d+)\]/)?.[1];
  const scope =
    xmlScope ?? (productIndex !== undefined ? "product" : "invoice");
  const index =
    xmlIndex ?? (productIndex !== undefined ? Number(productIndex) : undefined);
  return (
    <label
      id={
        issueField
          ? `invoice-field-${encodeURIComponent(issueField)}`
          : undefined
      }
      className="field"
      data-invalid={messages.length > 0 || undefined}
      data-xml-tag={derivedTag}
      data-xml-scope={derivedTag ? scope : undefined}
      data-xml-index={derivedTag ? index : undefined}
    >
      <span title={label}>
        <span className="field-label-text">
          {labelBreakAt ? (
            <>
              {labelBreakAt}
              <br />
              {label.slice(labelBreakAt.length).trim()}
            </>
          ) : (
            label
          )}
        </span>
        {(required || help) && (
          <span className="field-label-suffix">
            {required && (
              <b className="required-star" aria-label="bắt buộc">
                *
              </b>
            )}
            {help && <Help>{help}</Help>}
          </span>
        )}
      </span>
      {children}
      {messages.length > 0 && (
        <div className="field-validation-messages">
          {messages.map((message, index) => (
            <small className="field-validation-message" key={index}>
              {message}
            </small>
          ))}
        </div>
      )}
    </label>
  );
}
function formatBytes(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

function GrossHelp({ rate }: { rate: number }) {
  const group =
    rate === -1
      ? "GrossValue, VatAmountNoVAT, AmountNoVAT"
      : rate === -2
        ? "GrossValueNDeclared, VatAmountNDeclared, AmountNDeclared"
        : rate === -3
          ? "GrossValueContractor, VatAmountContractor, AmountOther"
          : rate === -5
            ? "GrossCTTC, VatAmountCTTC, AmountCTTC"
            : rate === -6
              ? "GrossKTPVDC, VatAmountKTPVDC, AmountKTPVDC"
              : rate === -7
                ? "GrossKTGTT, VatAmountKTGTT, AmountKTGTT"
                : `GrossValue${rate}, VatAmount${rate}, Amount${rate}`;
  const label =
    rate === -1
      ? "KCT"
      : rate === -2
        ? "KKKNT"
        : rate === -3
          ? "KHÁC"
          : rate === -5
            ? "CTTC"
            : rate === -6
              ? "KTPVDC"
              : rate === -7
                ? "KTGTT"
                : rate + "%";
  return (
    <span
      className="gross-help-trigger"
      tabIndex={0}
      aria-label={`Giải thích Gross cho thuế ${rate}`}
    >
      <CircleHelp size={15} />
      <span className="gross-help-popover" role="tooltip">
        <strong>Nhóm thuế {label}</strong>
        <span>Bộ trường tương ứng: {group}.</span>
        <code>
          GrossValue = Σ Total · VatAmount = Σ VATAmount · Amount = Σ Amount
        </code>
        <span>
          Có 2 cách: gửi đủ toàn bộ trường Gross của nhóm để API dùng số bạn
          truyền; hoặc bỏ bộ Gross để Softdreams tự cộng các dòng theo VATRate
          của từng Product.
        </span>
        <span>
          Mẫu hóa đơn gửi Gross từ dữ liệu đã nhập: mẫu một thuế lấy tổng hóa
          đơn, mẫu nhiều thuế cộng từng dòng và giữ Amount. Nhóm Gross gốc và
          Amount TT78 cần gửi đủ toàn bộ các thẻ liên quan, kể cả giá trị 0.
        </span>
      </span>
    </span>
  );
}
