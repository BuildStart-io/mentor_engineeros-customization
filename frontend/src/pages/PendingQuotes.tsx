import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useStaffAccess } from "@/hooks/useStaffAccess";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import {
  FileCheck2,
  Loader2,
  Send,
  Car,
  Phone,
  Droplet,
  MessageSquare,
  XCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
} from "lucide-react";
import { format } from "date-fns";

interface QuotationRequest {
  id: string;
  user_id: string;
  quote_code: string;
  phone_number: string;
  customer_name: string | null;
  service_type: "interior_detailing" | "cut_and_polish" | "full_service" | "mechanical" | "other";
  vehicle_model: string | null;
  vehicle_year: string | null;
  oil_brand: string | null;
  oil_viscosity: string | null;
  issue_summary: string | null;
  pricing_data: Record<string, any>;
  rendered_message: string | null;
  status: "pending_approval" | "quote_sent" | "booked" | "cancelled";
  created_at: string;
  updated_at: string;
}

const DEFAULT_TEMPLATES: Record<string, string> = {
  interior_detailing: `Dear Valued Customer,

💰 Price:
Vehicle Model: {{vehicle_model}}
Detailing Package: Interior
Total Price: Rs. {{total_price}}

Our detailing process is carried out under high professional standards to ensure premium quality results.

⏳ Completion Time:
The required time will depend on the vehicle model and the detailing process condition. Normally, it may take around 1 to 1.5 days to complete the job properly.

🔧 Interior Detailing Includes:
✔ Removing floor carpets for deep cleaning
✔ Cleaning hood lining
✔ Deep cleaning dashboard
✔ Door panel detailing
✔ Seat belt cleaning
✔ Full seat shampoo and treatment
✔ Complete interior sanitizing

We use Wurth professional chemicals and Wurth machines inside our dedicated detailing room to ensure the best and long-lasting finish.

⚠️ Important:
You must reserve your date before visiting, as we handle vehicles strictly by prior booking to maintain quality and proper time management.

Thank you for your trust.
Team Mentor Engineers
Location https://maps.app.goo.gl/JL8iiGFApYbRkBFX6`,
  cut_and_polish: `Cut & Polish Service

We use only *Würth* & 3M premium professional chemicals to provide a high-quality finish and long-lasting paint protection.

Vehicle Model: {{vehicle_model}}

Price: Rs. {{total_price}}/-

✅ Professional machine polishing
✅ Premium Würth & 3M products
✅ Restores gloss and removes light scratches

📅 *Advance booking is required.*
⏱️ Service time: 1 to 1½ days, depending on the vehicle's condition and the detailing process.

For bookings or more information, please contact *Team Mentor Engineers*.`,
  full_service: `Hi 👋

Here is your quotation for the *Full Service Package* ({{vehicle_model}}):

✔ Body Wash
✔ Under Wash
✔ Engine Wash & Engine Degreasing
✔ Interior Cleaning
✔ Wurth Terminal Protection
✔ Body Quick Wax

📄 We also provide a *Full Printed Report* including:

* Mechanical Inspection Report
* Diagnosis Report
* 12V Battery Report
  (Covering all vehicle components)

💰 Pricing:
• Engine Oil – Rs. {{engine_oil}}
• Oil Filter – Rs. {{oil_filter}}
• Full Service Package – Rs. {{full_service_package}}
• Engine Wash – Rs. {{engine_wash}}

❗ Note:

* Air Filter & A/C Filter are not included in this package
* Under Wax can be done for an additional Rs. 1500/-

Please let us know if you would like to proceed with the booking. Thank you! 🙏
Team Mentor Engineers`,
};

const SERVICE_LABELS: Record<string, string> = {
  interior_detailing: "Interior Detailing",
  cut_and_polish: "Cut & Polish",
  full_service: "Full Service Package",
  mechanical: "Mechanical Repair",
  other: "Other Inquiry",
};

const STATUS_BADGES: Record<string, string> = {
  pending_approval: "bg-amber-100 text-amber-800 border-amber-300",
  quote_sent: "bg-blue-100 text-blue-800 border-blue-300",
  booked: "bg-emerald-100 text-emerald-800 border-emerald-300",
  cancelled: "bg-slate-100 text-slate-600 border-slate-300",
};

function formatRs(val: string | number): string {
  const digits = String(val || "").replace(/[^\d]/g, "");
  if (!digits) return "______";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function parseNumeric(val: string): number {
  const n = Number(String(val || "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export default function PendingQuotes() {
  const { user } = useAuth();
  const { effectiveUserId } = useStaffAccess();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [quotes, setQuotes] = useState<QuotationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusTab, setStatusTab] = useState<string>("pending_approval");
  const [templates, setTemplates] = useState<Record<string, string>>(DEFAULT_TEMPLATES);

  // Approval dialog state
  const [activeQuote, setActiveQuote] = useState<QuotationRequest | null>(null);
  const [vehicleModel, setVehicleModel] = useState("");
  const [totalPrice, setTotalPrice] = useState("");
  const [engineOilPrice, setEngineOilPrice] = useState("");
  const [oilFilterPrice, setOilFilterPrice] = useState("");
  const [fullServicePrice, setFullServicePrice] = useState("");
  const [engineWashPrice, setEngineWashPrice] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [manualEdited, setManualEdited] = useState(false);
  const [sending, setSending] = useState(false);

  const targetUserId = effectiveUserId || user?.id;

  const fetchQuotesAndTemplates = useCallback(async () => {
    if (!targetUserId) return;
    setLoading(true);
    try {
      const [quotesRes, tplRes] = await Promise.all([
        (supabase.from("quotation_requests" as any) as any)
          .select("*")
          .eq("user_id", targetUserId)
          .order("created_at", { ascending: false }),
        supabase
          .from("settings")
          .select("value")
          .eq("user_id", targetUserId)
          .eq("key", "whatsapp_templates")
          .maybeSingle(),
      ]);

      if (quotesRes.error) throw quotesRes.error;
      setQuotes((quotesRes.data || []) as QuotationRequest[]);

      if (tplRes.data?.value && typeof tplRes.data.value === "object") {
        setTemplates({ ...DEFAULT_TEMPLATES, ...(tplRes.data.value as Record<string, string>) });
      }
    } catch (err: any) {
      toast({ title: "Error loading quotes", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [targetUserId, toast]);

  useEffect(() => {
    fetchQuotesAndTemplates();
  }, [fetchQuotesAndTemplates]);

  const buildRenderedMessage = useCallback(
    (
      quote: QuotationRequest,
      vModel: string,
      tot: string,
      oil: string,
      filter: string,
      fsPkg: string,
      engWash: string
    ) => {
      if (quote.service_type === "interior_detailing") {
        const tpl = templates.interior_detailing || DEFAULT_TEMPLATES.interior_detailing;
        return tpl
          .replace(/\{\{vehicle_model\}\}/g, vModel || "___________")
          .replace(/\{\{total_price\}\}/g, formatRs(tot));
      }
      if (quote.service_type === "cut_and_polish") {
        const tpl = templates.cut_and_polish || DEFAULT_TEMPLATES.cut_and_polish;
        return tpl
          .replace(/\{\{vehicle_model\}\}/g, vModel || "___________")
          .replace(/\{\{total_price\}\}/g, formatRs(tot));
      }
      if (quote.service_type === "full_service") {
        const tpl = templates.full_service || DEFAULT_TEMPLATES.full_service;
        return tpl
          .replace(/\{\{vehicle_model\}\}/g, vModel || "Your Vehicle")
          .replace(/\{\{engine_oil\}\}/g, formatRs(oil))
          .replace(/\{\{oil_filter\}\}/g, formatRs(filter))
          .replace(/\{\{full_service_package\}\}/g, formatRs(fsPkg))
          .replace(/\{\{engine_wash\}\}/g, formatRs(engWash));
      }
      return `Hello ${quote.customer_name || "Sir / Madam"}! 👋\n\nRegarding your ${vModel || "vehicle"} (${quote.issue_summary || "service inquiry"}):\n\nEstimated Price: Rs. ${formatRs(tot)}/-\n\nPlease let us know if you would like to visit our workshop. Thank you! 🙏\nTeam Mentor Engineers`;
    },
    [templates]
  );

  const openApprovalModal = (q: QuotationRequest) => {
    setActiveQuote(q);
    const vModel = [q.vehicle_model, q.vehicle_year].filter(Boolean).join(" ");
    setVehicleModel(vModel);
    const pd = q.pricing_data || {};
    const initTot = pd.total_price ? String(pd.total_price) : "";
    const initOil = pd.engine_oil ? String(pd.engine_oil) : "";
    const initFilter = pd.oil_filter ? String(pd.oil_filter) : "";
    const initFs = pd.full_service_package ? String(pd.full_service_package) : "7400";
    const initWash = pd.engine_wash ? String(pd.engine_wash) : "1900";

    setTotalPrice(initTot);
    setEngineOilPrice(initOil);
    setOilFilterPrice(initFilter);
    setFullServicePrice(initFs);
    setEngineWashPrice(initWash);
    setManualEdited(false);

    setPreviewText(
      q.rendered_message ||
        buildRenderedMessage(q, vModel, initTot, initOil, initFilter, initFs, initWash)
    );
  };

  useEffect(() => {
    if (!activeQuote || manualEdited) return;
    setPreviewText(
      buildRenderedMessage(
        activeQuote,
        vehicleModel,
        totalPrice,
        engineOilPrice,
        oilFilterPrice,
        fullServicePrice,
        engineWashPrice
      )
    );
  }, [
    activeQuote,
    vehicleModel,
    totalPrice,
    engineOilPrice,
    oilFilterPrice,
    fullServicePrice,
    engineWashPrice,
    manualEdited,
    buildRenderedMessage,
  ]);

  const handleApproveAndSend = async () => {
    if (!activeQuote || !targetUserId) return;
    if (!previewText.trim()) {
      toast({ title: "Message cannot be empty", variant: "destructive" });
      return;
    }

    setSending(true);
    try {
      const { data: sessionRow } = await supabase
        .from("user_wsender_sessions")
        .select("session_api_key, session_id")
        .eq("user_id", targetUserId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const sessionApiKey =
        (sessionRow as any)?.session_api_key ||
        (sessionRow as any)?.session_id ||
        `u_${targetUserId.replace(/-/g, "").substring(0, 20)}`;

      const { error: sendErr } = await supabase.functions.invoke("send-whatsapp-mentor-engineeros", {
        body: {
          to: activeQuote.phone_number,
          message: previewText.trim(),
          sessionApiKey,
        },
      });
      if (sendErr) throw sendErr;

      await supabase.from("conversations").insert({
        user_id: targetUserId,
        phone_number: activeQuote.phone_number,
        message: previewText.trim(),
        direction: "outbound",
        message_type: "text",
        metadata: { type: "approved_quotation", quote_code: activeQuote.quote_code },
      });

      const computedTotal =
        activeQuote.service_type === "full_service"
          ? parseNumeric(engineOilPrice) +
            parseNumeric(oilFilterPrice) +
            parseNumeric(fullServicePrice) +
            parseNumeric(engineWashPrice)
          : parseNumeric(totalPrice);

      const pricingData =
        activeQuote.service_type === "full_service"
          ? {
              engine_oil: parseNumeric(engineOilPrice),
              oil_filter: parseNumeric(oilFilterPrice),
              full_service_package: parseNumeric(fullServicePrice),
              engine_wash: parseNumeric(engineWashPrice),
              total_price: computedTotal,
            }
          : { total_price: computedTotal };

      const { error: updateErr } = await (supabase.from("quotation_requests" as any) as any)
        .update({
          vehicle_model: vehicleModel || activeQuote.vehicle_model,
          pricing_data: pricingData,
          rendered_message: previewText.trim(),
          status: "quote_sent",
        })
        .eq("id", activeQuote.id);

      if (updateErr) throw updateErr;

      toast({
        title: `Quotation ${activeQuote.quote_code} Sent! 📲`,
        description: `Sent to ${activeQuote.customer_name || activeQuote.phone_number}`,
      });
      setActiveQuote(null);
      fetchQuotesAndTemplates();
    } catch (err: any) {
      toast({
        title: "Failed to send quotation",
        description: err.message,
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  const handleCancelQuote = async (quoteId: string) => {
    try {
      const { error } = await (supabase.from("quotation_requests" as any) as any)
        .update({ status: "cancelled" })
        .eq("id", quoteId);
      if (error) throw error;
      toast({ title: "Quotation request cancelled" });
      fetchQuotesAndTemplates();
    } catch (err: any) {
      toast({ title: "Error cancelling", description: err.message, variant: "destructive" });
    }
  };

  const filteredQuotes = quotes.filter((q) => statusTab === "all" || q.status === statusTab);
  const pendingCount = quotes.filter((q) => q.status === "pending_approval").length;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2">
              <FileCheck2 className="h-7 w-7 text-primary" /> Pending Quotations
              {pendingCount > 0 && (
                <Badge className="bg-amber-500 text-white ml-1">{pendingCount} waiting</Badge>
              )}
            </h1>
            <p className="text-muted-foreground text-sm">
              Review customer vehicle details, enter prices, and send exact Mentor Engineers WhatsApp templates
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={fetchQuotesAndTemplates} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
        </div>

        <Tabs value={statusTab} onValueChange={setStatusTab}>
          <TabsList>
            <TabsTrigger value="pending_approval">
              Waiting Approval ({pendingCount})
            </TabsTrigger>
            <TabsTrigger value="quote_sent">Quote Sent</TabsTrigger>
            <TabsTrigger value="booked">Booked</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : filteredQuotes.length === 0 ? (
          <Card>
            <CardContent className="text-center py-12">
              <CheckCircle2 className="h-12 w-12 mx-auto text-muted-foreground opacity-40 mb-3" />
              <p className="font-medium">No quotation requests in this tab</p>
              <p className="text-sm text-muted-foreground mt-1">
                When customers inquire via WhatsApp, their vehicle details will appear here for your approval.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredQuotes.map((q) => (
              <Card key={q.id} className="flex flex-col justify-between shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <span className="font-mono text-primary">{q.quote_code}</span>
                        <Badge variant="outline" className="text-xs">
                          {SERVICE_LABELS[q.service_type] || q.service_type}
                        </Badge>
                      </CardTitle>
                      <CardDescription className="mt-1 flex items-center gap-1 text-xs">
                        <Clock className="h-3 w-3" />
                        {format(new Date(q.created_at), "MMM d, h:mm a")}
                      </CardDescription>
                    </div>
                    <Badge className={STATUS_BADGES[q.status]}>{q.status.replace("_", " ")}</Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 text-sm flex-1">
                  <div className="space-y-1">
                    <p className="font-semibold">{q.customer_name || "Customer"}</p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <Phone className="h-3 w-3" /> {q.phone_number}
                    </p>
                  </div>

                  <div className="bg-muted/40 rounded-md p-2.5 space-y-1 text-xs">
                    <p className="font-medium flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5 text-primary" />
                      {q.vehicle_model || "Model not specified"}
                      {q.vehicle_year ? ` (${q.vehicle_year})` : ""}
                    </p>
                    {(q.oil_brand || q.oil_viscosity) && (
                      <p className="text-muted-foreground flex items-center gap-1.5">
                        <Droplet className="h-3.5 w-3.5 text-amber-500" />
                        {[q.oil_brand, q.oil_viscosity].filter(Boolean).join(" ")}
                      </p>
                    )}
                    {q.issue_summary && (
                      <p className="text-muted-foreground pt-1 border-t">{q.issue_summary}</p>
                    )}
                    {q.pricing_data?.total_price > 0 && (
                      <p className="font-bold text-primary pt-1 border-t">
                        Approved: Rs. {formatRs(q.pricing_data.total_price)}/-
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <Button
                      size="sm"
                      className="flex-1 text-xs gap-1.5"
                      onClick={() => openApprovalModal(q)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {q.status === "pending_approval" ? "Approve & Send" : "View / Resend"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs px-2.5"
                      title="Open WhatsApp Chat"
                      onClick={() =>
                        navigate(`/dashboard/conversations?phone=${encodeURIComponent(q.phone_number)}`)
                      }
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                    </Button>
                    {q.status === "pending_approval" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-xs px-2 text-destructive hover:text-destructive"
                        title="Cancel Request"
                        onClick={() => handleCancelQuote(q.id)}
                      >
                        <XCircle className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Approve & Send Quotation Modal */}
        <Dialog open={!!activeQuote} onOpenChange={() => setActiveQuote(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                Approve & Send Quotation ({activeQuote?.quote_code})
              </DialogTitle>
              <DialogDescription>
                {activeQuote?.customer_name} • {activeQuote?.phone_number} •{" "}
                {activeQuote ? SERVICE_LABELS[activeQuote.service_type] : ""}
              </DialogDescription>
            </DialogHeader>

            {activeQuote && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 py-2">
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Vehicle Model</Label>
                    <Input
                      value={vehicleModel}
                      onChange={(e) => {
                        setManualEdited(false);
                        setVehicleModel(e.target.value);
                      }}
                      placeholder="e.g. Wagon R / Vezel / Axio"
                    />
                  </div>

                  {activeQuote.service_type === "full_service" ? (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label>Engine Oil (Rs.)</Label>
                          <Input
                            type="number"
                            value={engineOilPrice}
                            onChange={(e) => {
                              setManualEdited(false);
                              setEngineOilPrice(e.target.value);
                            }}
                            placeholder="15750"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Oil Filter (Rs.)</Label>
                          <Input
                            type="number"
                            value={oilFilterPrice}
                            onChange={(e) => {
                              setManualEdited(false);
                              setOilFilterPrice(e.target.value);
                            }}
                            placeholder="2240"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Full Service Pkg (Rs.)</Label>
                          <Input
                            type="number"
                            value={fullServicePrice}
                            onChange={(e) => {
                              setManualEdited(false);
                              setFullServicePrice(e.target.value);
                            }}
                            placeholder="7400"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Engine Wash (Rs.)</Label>
                          <Input
                            type="number"
                            value={engineWashPrice}
                            onChange={(e) => {
                              setManualEdited(false);
                              setEngineWashPrice(e.target.value);
                            }}
                            placeholder="1900"
                          />
                        </div>
                      </div>
                      {(activeQuote.oil_brand || activeQuote.oil_viscosity) && (
                        <p className="text-xs text-muted-foreground bg-muted p-2 rounded">
                          Customer Requested Oil:{" "}
                          <strong>
                            {[activeQuote.oil_brand, activeQuote.oil_viscosity]
                              .filter(Boolean)
                              .join(" ")}
                          </strong>
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="space-y-1.5">
                      <Label>Total Price (Rs.)</Label>
                      <Input
                        type="number"
                        value={totalPrice}
                        onChange={(e) => {
                          setManualEdited(false);
                          setTotalPrice(e.target.value);
                        }}
                        placeholder="e.g. 14000 or 18000"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label>WhatsApp Message Preview</Label>
                    {manualEdited && (
                      <button
                        type="button"
                        className="text-xs text-primary underline"
                        onClick={() => setManualEdited(false)}
                      >
                        Reset to template
                      </button>
                    )}
                  </div>
                  <Textarea
                    rows={15}
                    className="text-xs font-mono leading-relaxed"
                    value={previewText}
                    onChange={(e) => {
                      setManualEdited(true);
                      setPreviewText(e.target.value);
                    }}
                  />
                </div>
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setActiveQuote(null)}>
                Close
              </Button>
              <Button onClick={handleApproveAndSend} disabled={sending} className="gap-1.5">
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Approve & Send on WhatsApp
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
