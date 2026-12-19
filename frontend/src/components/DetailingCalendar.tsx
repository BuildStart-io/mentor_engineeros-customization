import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { Calendar, momentLocalizer } from 'react-big-calendar';
import moment from 'moment';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useStaffAccess } from '@/hooks/useStaffAccess';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Phone, Car, Clock, Plus, Ban, Trash2, Loader2 } from 'lucide-react';

const localizer = momentLocalizer(moment);

interface Order {
  id: string;
  customer_name: string;
  customer_phone: string;
  total_amount: number;
  status: string;
  created_at: string;
  order_items?: any;
  custom_fields?: Record<string, any> | null;
}

interface BlockedDate {
  id: string;
  blocked_date: string;
  reason: string | null;
}

interface DetailingCalendarProps {
  orders: Order[];
  onBookingAdded?: () => void;
}

export default function DetailingCalendar({ orders, onBookingAdded }: DetailingCalendarProps) {
  const { user } = useAuth();
  const { effectiveUserId } = useStaffAccess();
  const { toast } = useToast();
  const targetUserId = effectiveUserId || user?.id;

  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [addBookingOpen, setAddBookingOpen] = useState(false);
  const [blockDateOpen, setBlockDateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Manual phone/walk-in booking form
  const [bookingDate, setBookingDate] = useState(moment().add(1, 'day').format('YYYY-MM-DD'));
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [servicePackage, setServicePackage] = useState('Interior Detailing');
  const [totalAmount, setTotalAmount] = useState('14000');

  // Block date form
  const [dateToBlock, setDateToBlock] = useState(moment().add(1, 'day').format('YYYY-MM-DD'));
  const [blockReason, setBlockReason] = useState('Workshop Busy / Phone Booking Full');

  const fetchBlockedDates = useCallback(async () => {
    if (!targetUserId) return;
    const { data } = await (supabase.from('blocked_dates' as any) as any)
      .select('id, blocked_date, reason')
      .eq('user_id', targetUserId)
      .order('blocked_date', { ascending: true });
    if (data) setBlockedDates(data as BlockedDate[]);
  }, [targetUserId]);

  useEffect(() => {
    fetchBlockedDates();
  }, [fetchBlockedDates]);

  const handleAddManualBooking = async () => {
    if (!targetUserId) return;
    if (!bookingDate || !customerName.trim() || !customerPhone.trim()) {
      toast({ title: 'Please fill date, customer name, and phone', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const amount = Number(totalAmount) || 0;
      const { error } = await supabase.from('orders').insert({
        user_id: targetUserId,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        whatsapp_phone: customerPhone.trim(),
        order_items: [{ name: servicePackage, price: amount, quantity: 1, product_type: 'physical' }],
        payment_method: 'cod',
        total_amount: amount,
        status: 'confirmed',
        special_instructions: `Phone/Walk-in Booking | Vehicle: ${vehicleNumber || 'N/A'} (${vehicleModel || ''}) Slot: ${bookingDate} 08:30 AM`,
        custom_fields: {
          service_category: 'detailing',
          service_package: servicePackage,
          vehicle_model: vehicleModel.trim(),
          vehicle_number: vehicleNumber.trim(),
          booking_date: bookingDate,
          booking_time: '08:30 AM',
          source: 'manual_dashboard',
        },
      });

      if (error) {
        if (error.code === '23505') {
          toast({
            title: 'Date Already Booked!',
            description: `A detailing vehicle is already booked on ${bookingDate}. Max 1 vehicle per day allowed.`,
            variant: 'destructive',
          });
          return;
        }
        throw error;
      }

      toast({ title: 'Detailing Booking Added ✅', description: `${customerName} booked for ${bookingDate} at 08:30 AM` });
      setAddBookingOpen(false);
      setCustomerName('');
      setCustomerPhone('');
      setVehicleModel('');
      setVehicleNumber('');
      onBookingAdded?.();
    } catch (err: any) {
      toast({ title: 'Error adding booking', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleBlockDate = async () => {
    if (!targetUserId || !dateToBlock) return;
    setSaving(true);
    try {
      const { error } = await (supabase.from('blocked_dates' as any) as any).insert({
        user_id: targetUserId,
        blocked_date: dateToBlock,
        reason: blockReason.trim() || 'Blocked by Admin',
      });
      if (error) {
        if (error.code === '23505') {
          toast({ title: 'Date is already blocked', variant: 'destructive' });
          return;
        }
        throw error;
      }
      toast({ title: `Date ${dateToBlock} Blocked 🚫`, description: 'WhatsApp bot will skip this date.' });
      setBlockDateOpen(false);
      fetchBlockedDates();
    } catch (err: any) {
      toast({ title: 'Error blocking date', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleUnblockDate = async (id: string, dateStr: string) => {
    const { error } = await (supabase.from('blocked_dates' as any) as any).delete().eq('id', id);
    if (error) {
      toast({ title: 'Error unblocking date', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: `Date ${dateStr} Unblocked ✅` });
    fetchBlockedDates();
  };

  const events = useMemo(() => {
    const orderEvents = orders
      .filter(o => {
        if (o.status === 'cancelled') return false;
        const cf = o.custom_fields;
        if (!cf) return false;
        const cat = (cf.service_category || '').toLowerCase();
        const pkg = (cf.service_package || '').toLowerCase();
        return (
          cat.includes('detail') ||
          cat.includes('polish') ||
          pkg.includes('detail') ||
          pkg.includes('polish') ||
          (Array.isArray(cf.add_ons) && cf.add_ons.some((a: string) => a.toLowerCase().includes('detail'))) ||
          (Array.isArray(o.order_items) && o.order_items.some((i: any) => (i.name || '').toLowerCase().includes('detail') || (i.name || '').toLowerCase().includes('polish')))
        );
      })
      .map(o => {
        const dateStr = o.custom_fields?.booking_date;
        if (!dateStr) return null;
        let parsed = moment(dateStr, ['YYYY-MM-DD', 'YYYY/MM/DD', 'DD-MM-YYYY', 'DD/MM/YYYY', moment.ISO_8601], true);
        if (!parsed.isValid()) parsed = moment(dateStr);
        const finalMoment = parsed.isValid() ? parsed : moment(o.created_at);
        const start = finalMoment.clone().set({ hour: 8, minute: 30, second: 0 }).toDate();
        const end = finalMoment.clone().set({ hour: 17, minute: 30, second: 0 }).toDate();
        return {
          id: o.id,
          title: o.customer_name,
          start,
          end,
          isBlocked: false,
          resource: o,
        };
      })
      .filter(Boolean);

    const blockedEvents = blockedDates.map(b => {
      const m = moment(b.blocked_date, 'YYYY-MM-DD');
      return {
        id: `blocked-${b.id}`,
        title: `BLOCKED: ${b.reason || 'Unavailable'}`,
        start: m.clone().set({ hour: 8, minute: 30, second: 0 }).toDate(),
        end: m.clone().set({ hour: 17, minute: 30, second: 0 }).toDate(),
        isBlocked: true,
        resource: b,
      };
    });

    return [...orderEvents, ...blockedEvents];
  }, [orders, blockedDates]);

  const CustomEvent = ({ event }: any) => {
    if (event.isBlocked) {
      const b = event.resource as BlockedDate;
      return (
        <div className="p-1.5 h-full flex flex-col justify-between text-xs">
          <div className="font-bold flex items-center gap-1">
            <Ban className="h-3 w-3 shrink-0" /> BLOCKED
          </div>
          <div className="truncate text-[11px] opacity-90">{b.reason || 'Workshop Busy'}</div>
          <button
            type="button"
            className="mt-1 inline-flex items-center gap-1 text-[10px] underline text-white/90 hover:text-white"
            onClick={(e) => {
              e.stopPropagation();
              handleUnblockDate(b.id, b.blocked_date);
            }}
          >
            <Trash2 className="h-2.5 w-2.5" /> Unblock
          </button>
        </div>
      );
    }

    const o = event.resource as Order;
    const cf = o.custom_fields || {};

    return (
      <div className="p-1.5 h-full flex flex-col gap-1 overflow-hidden text-xs">
        <div className="font-bold truncate text-[13px]">{o.customer_name}</div>
        <div className="flex items-center gap-1.5 truncate text-white/90">
          <Phone className="h-3 w-3 shrink-0" />
          <span>{o.customer_phone}</span>
        </div>
        <div className="flex items-center gap-1.5 truncate text-white/90">
          <Car className="h-3 w-3 shrink-0" />
          <span>{cf.vehicle_number || "No Plate"}</span>
        </div>
        <div className="flex items-center gap-1.5 truncate text-white/90 text-[10px]">
          <span>{cf.service_package || "Detailing"}</span>
        </div>
        <div className="flex items-center justify-between mt-auto pt-1 border-t border-white/20">
          <div className="flex items-center gap-1 truncate text-white font-semibold text-[10px]">
            <span>LKR {Number(o.total_amount || 0).toFixed(0)}</span>
          </div>
          <div className="flex items-center gap-1 truncate text-white/90 text-[10px]">
            <Clock className="h-2.5 w-2.5 shrink-0" />
            <span>8:30 AM</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <Card className="mt-6 border-slate-200 dark:border-slate-800 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
      <CardHeader className="pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-xl flex items-center gap-2">
            Detailing Service Calendar
            <Badge variant="outline" className="ml-2 bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-300 dark:border-blue-800">
              Strict Max 1 Vehicle / Day (8:30 AM)
            </Badge>
          </CardTitle>
          <CardDescription>
            Database-enforced 1 vehicle/day lock. Add phone bookings or block busy dates so the WhatsApp bot automatically skips them.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => setBlockDateOpen(true)}>
            <Ban className="h-3.5 w-3.5 text-red-600" /> Block Date
          </Button>
          <Button size="sm" className="gap-1.5 text-xs" onClick={() => setAddBookingOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Phone Booking
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[750px] w-full rounded-md border p-4 bg-white dark:bg-slate-950 shadow-inner">
          <style dangerouslySetInnerHTML={{__html: `
            .rbc-calendar { font-family: inherit; }
            .rbc-event { padding: 0 !important; border: none !important; }
            .rbc-event-content { height: 100%; }
            .rbc-today { background-color: rgba(59, 130, 246, 0.05); }
            .rbc-off-range-bg { background-color: rgba(0, 0, 0, 0.02); }
            .dark .rbc-off-range-bg { background-color: rgba(255, 255, 255, 0.02); }
            .dark .rbc-month-view, .dark .rbc-month-row, .dark .rbc-header { border-color: rgba(255, 255, 255, 0.1); }
            .dark .rbc-day-bg { border-left-color: rgba(255, 255, 255, 0.1); }
          `}} />
          <Calendar
            localizer={localizer}
            events={events as any}
            startAccessor="start"
            endAccessor="end"
            style={{ height: '100%' }}
            views={['month', 'week', 'day']}
            defaultView="month"
            popup={true}
            components={{
              event: CustomEvent
            }}
            eventPropGetter={(ev: any) => ({
              className: ev.isBlocked
                ? 'bg-red-600 text-white border border-red-700 shadow-sm rounded-md'
                : 'bg-blue-600 text-white border border-blue-700 shadow-sm rounded-md hover:brightness-110 transition-all',
              style: { minHeight: ev.isBlocked ? '70px' : '110px' }
            })}
          />
        </div>
      </CardContent>

      {/* Add Phone/Walk-in Booking Dialog */}
      <Dialog open={addBookingOpen} onOpenChange={setAddBookingOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Phone / Walk-in Detailing Booking</DialogTitle>
            <DialogDescription>
              Locks this date (8:30 AM drop-off) in the database so WhatsApp customers cannot double-book it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Booking Date</Label>
                <Input type="date" value={bookingDate} onChange={(e) => setBookingDate(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Service Package</Label>
                <Select value={servicePackage} onValueChange={setServicePackage}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Interior Detailing">Interior Detailing</SelectItem>
                    <SelectItem value="Cut & Polish">Cut & Polish</SelectItem>
                    <SelectItem value="Full Detailing Package">Full Detailing</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Customer Name</Label>
                <Input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="e.g. Kamal" />
              </div>
              <div className="space-y-1">
                <Label>Phone Number</Label>
                <Input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="9477XXXXXXX" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Vehicle Model</Label>
                <Input value={vehicleModel} onChange={(e) => setVehicleModel(e.target.value)} placeholder="e.g. Wagon R / Vezel" />
              </div>
              <div className="space-y-1">
                <Label>Vehicle Plate No.</Label>
                <Input value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="e.g. WP CAA-1234" />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Total Price (LKR)</Label>
              <Input type="number" value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddBookingOpen(false)}>Cancel</Button>
            <Button onClick={handleAddManualBooking} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />} Save Booking
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Block Date Dialog */}
      <Dialog open={blockDateOpen} onOpenChange={setBlockDateOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Block Detailing Date</DialogTitle>
            <DialogDescription>
              The WhatsApp bot will automatically skip blocked dates when offering available slots.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Date to Block</Label>
              <Input type="date" value={dateToBlock} onChange={(e) => setDateToBlock(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Reason</Label>
              <Input value={blockReason} onChange={(e) => setBlockReason(e.target.value)} placeholder="Workshop Busy / Holiday" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBlockDateOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleBlockDate} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />} Block Date
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
