import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useStaffAccess } from "@/hooks/useStaffAccess";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Save, Plus, X, ShieldBan, Filter, FileText } from "lucide-react";

export default function WorkshopFiltersAndTemplates() {
  const { user } = useAuth();
  const { effectiveUserId } = useStaffAccess();
  const { toast } = useToast();
  const targetUserId = effectiveUserId || user?.id;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Ignored contacts (Suppliers / Staff / Accountants)
  const [ignoredNumbers, setIgnoredNumbers] = useState<string[]>([]);
  const [newNumber, setNewNumber] = useState("");

  // Ad triggers
  const [adTriggersEnabled, setAdTriggersEnabled] = useState(true);
  const [adKeywords, setAdKeywords] = useState<string[]>([]);
  const [newKeyword, setNewKeyword] = useState("");

  // 4 Exact WhatsApp Templates
  const [tplInterior, setTplInterior] = useState("");
  const [tplCutPolish, setTplCutPolish] = useState("");
  const [tplFullService, setTplFullService] = useState("");
  const [tplKindReminder, setTplKindReminder] = useState("");

  useEffect(() => {
    if (!targetUserId) return;
    const load = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from("settings")
          .select("key, value")
          .eq("user_id", targetUserId)
          .in("key", ["ignored_contacts", "ad_triggers", "whatsapp_templates"]);

        if (error) throw error;
        for (const row of data || []) {
          const v = (row.value || {}) as any;
          if (row.key === "ignored_contacts") {
            setIgnoredNumbers(Array.isArray(v.numbers) ? v.numbers : []);
          } else if (row.key === "ad_triggers") {
            setAdTriggersEnabled(v.enabled ?? true);
            setAdKeywords(Array.isArray(v.keywords) ? v.keywords : []);
          } else if (row.key === "whatsapp_templates") {
            setTplInterior(v.interior_detailing || "");
            setTplCutPolish(v.cut_and_polish || "");
            setTplFullService(v.full_service || "");
            setTplKindReminder(v.kind_reminder || "");
          }
        }
      } catch (err: any) {
        toast({ title: "Error loading workshop filters", description: err.message, variant: "destructive" });
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [targetUserId, toast]);

  const upsertSetting = async (key: string, value: any, label: string) => {
    if (!targetUserId) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("settings")
        .upsert({ user_id: targetUserId, key, value }, { onConflict: "user_id,key" });
      if (error) throw error;
      toast({ title: `${label} saved ✅` });
    } catch (err: any) {
      toast({ title: `Failed to save ${label}`, description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const addIgnoredNumber = () => {
    const cleaned = newNumber.replace(/[^\d]/g, "");
    if (!cleaned) return;
    const normalized = cleaned.length === 10 && cleaned.startsWith("0") ? `94${cleaned.slice(1)}` : cleaned;
    if (!ignoredNumbers.includes(normalized)) {
      const updated = [...ignoredNumbers, normalized];
      setIgnoredNumbers(updated);
      upsertSetting("ignored_contacts", { numbers: updated }, "Ignored contacts");
    }
    setNewNumber("");
  };

  const removeIgnoredNumber = (num: string) => {
    const updated = ignoredNumbers.filter((n) => n !== num);
    setIgnoredNumbers(updated);
    upsertSetting("ignored_contacts", { numbers: updated }, "Ignored contacts");
  };

  const addKeyword = () => {
    const kw = newKeyword.trim().toLowerCase();
    if (!kw) return;
    if (!adKeywords.includes(kw)) {
      const updated = [...adKeywords, kw];
      setAdKeywords(updated);
      upsertSetting("ad_triggers", { enabled: adTriggersEnabled, keywords: updated }, "Ad triggers");
    }
    setNewKeyword("");
  };

  const removeKeyword = (kw: string) => {
    const updated = adKeywords.filter((k) => k !== kw);
    setAdKeywords(updated);
    upsertSetting("ad_triggers", { enabled: adTriggersEnabled, keywords: updated }, "Ad triggers");
  };

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Ignored / Muted Contacts */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldBan className="h-5 w-5 text-red-500" />
            Muted / Ignored Contacts (Suppliers, Accountants & Staff)
          </CardTitle>
          <CardDescription>
            The WhatsApp bot will NEVER reply to these numbers (not even media auto-replies or welcome messages).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2 max-w-md">
            <Input
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
              placeholder="e.g. 0771234567 or 94771234567"
              onKeyDown={(e) => e.key === "Enter" && addIgnoredNumber()}
            />
            <Button type="button" onClick={addIgnoredNumber} disabled={saving} className="gap-1">
              <Plus className="h-4 w-4" /> Mute
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {ignoredNumbers.length === 0 ? (
              <p className="text-xs text-muted-foreground">No muted numbers yet.</p>
            ) : (
              ignoredNumbers.map((num) => (
                <Badge key={num} variant="secondary" className="gap-1.5 py-1 px-2.5 font-mono text-xs">
                  {num}
                  <button type="button" onClick={() => removeIgnoredNumber(num)} className="hover:text-destructive">
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* 2. Ad Trigger Filter */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Filter className="h-5 w-5 text-primary" />
              Facebook Ad & Service Intent Filter
            </CardTitle>
            <CardDescription className="mt-1">
              When enabled, the bot only engages new chats whose first message contains one of these keywords (ignoring random/personal/tax messages).
            </CardDescription>
          </div>
          <Switch
            checked={adTriggersEnabled}
            onCheckedChange={(checked) => {
              setAdTriggersEnabled(checked);
              upsertSetting("ad_triggers", { enabled: checked, keywords: adKeywords }, "Ad trigger filter");
            }}
          />
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2 max-w-md">
            <Input
              value={newKeyword}
              onChange={(e) => setNewKeyword(e.target.value)}
              placeholder="Add keyword (e.g. can i get more info)"
              onKeyDown={(e) => e.key === "Enter" && addKeyword()}
            />
            <Button type="button" variant="outline" onClick={addKeyword} disabled={saving} className="gap-1">
              <Plus className="h-4 w-4" /> Add
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {adKeywords.map((kw) => (
              <Badge key={kw} variant="outline" className="gap-1 py-1 px-2 text-xs">
                {kw}
                <button type="button" onClick={() => removeKeyword(kw)} className="hover:text-destructive">
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 3. Exact WhatsApp Templates */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileText className="h-5 w-5 text-emerald-600" />
            Standard WhatsApp Quotation & Reminder Templates
          </CardTitle>
          <CardDescription>
            Used in Dashboard → Pending Quotes and automated 2-day Kind Reminders. Keep placeholders like{" "}
            <code>{"{{vehicle_model}}"}</code>, <code>{"{{total_price}}"}</code>,{" "}
            <code>{"{{engine_oil}}"}</code>, <code>{"{{booking_date}}"}</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <Label>1. Interior Detailing Template</Label>
            <Textarea rows={8} className="text-xs font-mono" value={tplInterior} onChange={(e) => setTplInterior(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>2. Cut & Polish Template</Label>
            <Textarea rows={7} className="text-xs font-mono" value={tplCutPolish} onChange={(e) => setTplCutPolish(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>3. Full Service Package Template</Label>
            <Textarea rows={9} className="text-xs font-mono" value={tplFullService} onChange={(e) => setTplFullService(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>4. Automated 2-Day Kind Reminder Template</Label>
            <Textarea rows={4} className="text-xs font-mono" value={tplKindReminder} onChange={(e) => setTplKindReminder(e.target.value)} />
          </div>
          <Button
            disabled={saving}
            onClick={() =>
              upsertSetting(
                "whatsapp_templates",
                {
                  interior_detailing: tplInterior,
                  cut_and_polish: tplCutPolish,
                  full_service: tplFullService,
                  kind_reminder: tplKindReminder,
                },
                "WhatsApp templates"
              )
            }
          >
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Save All Templates
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
