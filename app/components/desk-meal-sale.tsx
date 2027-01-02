'use client';

import {useCallback, useEffect, useMemo, useState} from 'react';
import {Loader2, Minus, Plus, RefreshCw, ShoppingBag, Undo2, UtensilsCrossed} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {useAccess} from '@/app/context/AccessContext';
import {useSocket} from '@/app/context/SocketContext';
import {BOOKING_URL, DASHBOARD_URL} from '@/src/config/env';
import {creditAuthHeaders} from '@/lib/credit-auth';
import {CartLine, MenuItem, cartSubtotal, inr, parseDiscount, quantityOf, salePhone, saleSummary, setQuantity} from '@/lib/meal-sale';
import {memberCode, percentOf, useMembership} from '@/lib/memberships';
import {DeskCustomer, MIN_SEARCH, searchDeskCustomers} from '@/lib/desk-customers';
import {DEMO_MODE} from '@/lib/demo';
import {addReturn, demoReturns, newReturnKey, saleRefund, saleReturnables, saveDemoReturn} from '@/lib/meal-return';
import {describeParts, splitState, type SplitDraft} from '@/lib/split-payment';
import SplitPaymentInput from './split-payment-input';
import MealReturnDialog, {type ReturnChoice} from './meal-return-dialog';

type Category = {id: number; name: string; menus: MenuItem[]};
type Sale = {
  id: number; transaction_id: number; customer_name: string; customer_phone: string | null;
  items: {menu_item_id?: number; name: string; quantity: number; unit_price?: number}[]; subtotal: number; discount: number; total: number;
  collect: number; mode_of_payment: string; staff_name: string | null; created_at: string | null;
  /** Handed back later: {menu_item_id: qty}, and the rupees paid back. */
  returned?: Record<string, number>; refunded?: number;
};
const METHODS = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['split', 'Split']] as const;
type Method = (typeof METHODS)[number][0];

const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const timeOf = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString('en-IN', {hour: 'numeric', minute: '2-digit'}) : '';

export default function DeskMealSale({vendorId}: {vendorId: number | null}) {
  const {can} = useAccess();
  const {socket} = useSocket();
  const [categories, setCategories] = useState<Category[]>([]);
  const [category, setCategory] = useState<number | null>(null);
  const [menuError, setMenuError] = useState('');
  const [menuLoading, setMenuLoading] = useState(true);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  // The saved gamer this bill is for, once staff pick one from the search.
  const [picked, setPicked] = useState<DeskCustomer | null>(null);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<DeskCustomer[]>([]);
  const [searchState, setSearchState] = useState<'idle' | 'searching' | 'done' | 'failed'>('idle');
  const [discountText, setDiscountText] = useState('');
  const [method, setMethod] = useState<Method>('cash');
  const [splitDraft, setSplitDraft] = useState<SplitDraft>({});
  const [requestKey, setRequestKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [sales, setSales] = useState<Sale[]>([]);
  const [salesError, setSalesError] = useState('');
  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnError, setReturnError] = useState('');
  const [returnKey, setReturnKey] = useState(newReturnKey);

  const allowed = can('booking.manage');

  const loadMenu = useCallback(async () => {
    if (!vendorId) return;
    setMenuLoading(true); setMenuError('');
    try {
      const response = await fetch(`${DASHBOARD_URL}/api/vendor/${vendorId}/extra-services`, {cache: 'no-store'});
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data?.message || data?.error || 'Could not load the menu.');
      const rows: Category[] = (data.categories || []).map((c: Category) => ({...c, menus: (c.menus || []).filter(m => Number(m.price) > 0)}))
        .filter((c: Category) => c.menus.length > 0);
      setCategories(rows);
      setCategory(previous => rows.some(c => c.id === previous) ? previous : rows[0]?.id ?? null);
      // Keep the cart in step with the latest prices and stock.
      const latest = new Map(rows.flatMap(c => c.menus).map(m => [m.id, m]));
      setCart(previous => previous.flatMap(line => {
        const item = latest.get(line.item.id);
        return item ? setQuantity([], item, line.quantity) : [];
      }));
    } catch (e) {
      setMenuError(e instanceof Error ? e.message : 'Could not load the menu.');
    } finally {
      setMenuLoading(false);
    }
  }, [vendorId]);

  const loadSales = useCallback(async () => {
    if (!vendorId || !allowed) return;
    try {
      const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/meal-sales`, {headers: creditAuthHeaders(), cache: 'no-store'});
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) throw new Error(data?.error || data?.message || 'Could not load today’s sales.');
      let rows: Sale[] = Array.isArray(data.sales) ? data.sales : [];
      if (DEMO_MODE) {
        // Demo returns are not saved on the server: add this tab's ones.
        rows = rows.map(sale => {
          const extra = demoReturns('sale', sale.id);
          if (!Object.keys(extra).length) return sale;
          let returned = {...(sale.returned || {})}; let refunded = Number(sale.refunded || 0);
          for (const [item, qty] of Object.entries(extra)) {
            const unit = sale.items.find(i => String(i.menu_item_id) === item)?.unit_price ?? 0;
            refunded += saleRefund(unit, qty, sale.total, refunded);
            returned = addReturn(returned, item, qty);
          }
          return {...sale, returned, refunded};
        });
      }
      setSales(rows); setSalesError('');
    } catch (e) {
      setSalesError(e instanceof Error ? e.message : 'Could not load today’s sales.');
    }
  }, [vendorId, allowed]);

  useEffect(() => { void loadMenu(); void loadSales(); }, [loadMenu, loadSales]);

  // Another desk screen recorded a sale: refresh the list and stock.
  useEffect(() => {
    if (!socket) return;
    const onSale = (payload: {vendorId?: number}) => {
      if (Number(payload?.vendorId) !== Number(vendorId)) return;
      void loadSales(); void loadMenu();
    };
    socket.on('desk_meal_sale', onSale);
    return () => { socket.off('desk_meal_sale', onSale); };
  }, [socket, vendorId, loadSales, loadMenu]);

  const subtotal = cartSubtotal(cart);
  const discount = parseDiscount(discountText, subtotal);
  const typedCode = memberCode(phone);
  const phoneToSave = typedCode ? undefined : salePhone(phone);
  // A cafe member gets their plan's food % after any staff discount.
  const {membership, loading: memberLoading} = useMembership(vendorId, picked ? {userId: picked.id} : {phone: phoneToSave || typedCode || ''});
  // A Member ID typed in the phone box becomes that member's name and phone.
  const codeMember = typedCode && membership?.member_code === typedCode ? membership : null;
  useEffect(() => {
    if (!codeMember) return;
    pick({id: codeMember.user_id, name: codeMember.customer_name || 'Member', phone: codeMember.customer_phone || null});
  }, [codeMember]);

  const searchText = query.trim();
  useEffect(() => {
    setMatches([]);
    if (!vendorId || searchText.length < MIN_SEARCH || memberCode(searchText)) { setSearchState('idle'); return; }
    setSearchState('searching');
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchDeskCustomers(vendorId, searchText, controller.signal)
        .then(rows => { if (!controller.signal.aborted) { setMatches(rows); setSearchState('done'); } })
        .catch(() => { if (!controller.signal.aborted) setSearchState('failed'); });
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [vendorId, searchText]);

  const pick = (customer: DeskCustomer) => {
    setPicked(customer); setName(customer.name); setPhone(customer.phone || ''); setQuery('');
  };
  // Typing after a pick means someone else, so the picked gamer's other detail goes too.
  const typeName = (value: string) => {
    if (picked) { setPicked(null); setPhone(''); }
    setName(value); setQuery(value);
  };
  const typePhone = (value: string) => {
    if (picked) { setPicked(null); setName(''); }
    setPhone(value); setQuery(value);
  };
  const [useMember, setUseMember] = useState(true);
  const memberPercent = membership && useMember ? membership.plan.food_discount_percent : 0;
  const memberDiscount = discount == null ? 0 : Math.min(subtotal - discount, percentOf(subtotal - discount, memberPercent));
  const total = discount == null ? null : subtotal - discount - memberDiscount;
  const split = splitState(splitDraft, total ?? 0);
  const splitPending = method === 'split' && !!total && !split.ok;
  const items = useMemo(() => categories.find(c => c.id === category)?.menus ?? [], [categories, category]);
  const todayTotal = sales.reduce((sum, sale) => sum + sale.collect - Number(sale.refunded || 0), 0);

  const change = (item: MenuItem, quantity: number) => {
    setCart(previous => setQuantity(previous, item, quantity));
    setRequestKey(newKey()); setMessage(''); setError('');
  };

  const reset = () => {
    setCart([]); setName(''); setPhone(''); setPicked(null); setQuery(''); setDiscountText(''); setSplitDraft({});
    setRequestKey(newKey());
  };

  const record = async () => {
    if (!vendorId || total == null || busy || splitPending) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/meal-sales`, {
        method: 'POST', headers: creditAuthHeaders(),
        body: JSON.stringify({
          items: cart.map(line => ({menu_item_id: line.item.id, quantity: line.quantity})),
          mode_of_payment: method === 'split' ? split.parts[0]?.mode ?? 'cash' : method,
          payments: method === 'split' && total > 0 ? split.parts : undefined, discount: discount ?? 0, expected_total: total,
          apply_membership: memberPercent > 0 || undefined,
          customer_name: name.trim() || undefined, customer_phone: phoneToSave,
          customer_id: picked?.id,
          idempotency_key: requestKey,
        }),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 404 || response.status === 405) throw new Error('Food sales are not switched on for this cafe yet. Ask Hash support to update the booking service.');
      if (!response.ok || !data?.success) {
        if (response.status === 409) void loadMenu();
        throw new Error(data?.error || data?.message || 'Could not record the sale. Nothing was charged. Please try again.');
      }
      const sale: Sale | undefined = data.sale;
      const methodLabel = method === 'split' ? describeParts(split.parts) : METHODS.find(m => m[0] === method)?.[1] ?? method;
      if (!sale || typeof sale.collect !== 'number') {
        // The public demo answers writes locally without saving them.
        if (data.demo) {
          setMessage(`Demo: ${inr(total)} by ${methodLabel} would be recorded. Nothing is saved in the demo.`);
          reset();
          return;
        }
        throw new Error('The sale may not have been saved. Check Transactions before charging again.');
      }
      setMessage(`Recorded ${inr(sale.collect)} by ${methodLabel} for ${sale.customer_name}.`);
      reset();
      void loadSales(); void loadMenu();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record the sale.');
    } finally {
      setBusy(false);
    }
  };

  const returnChoices: ReturnChoice[] = returnSale
    ? saleReturnables(returnSale.items, returnSale.returned).map(item => ({
      key: item.menu_item_id, name: item.name, unitPrice: item.unit_price, remaining: item.remaining,
    }))
    : [];

  const openReturn = (sale: Sale) => {
    setReturnError(''); setReturnKey(newReturnKey()); setReturnSale(sale);
  };

  const submitReturn = async (choice: ReturnChoice, quantity: number, reason: string, restock: boolean) => {
    if (!vendorId || !returnSale || returnBusy) return;
    setReturnBusy(true); setReturnError('');
    const refund = saleRefund(choice.unitPrice, quantity, returnSale.total, returnSale.refunded);
    try {
      const response = await fetch(`${BOOKING_URL}/api/vendor/${vendorId}/meal-sales/${returnSale.id}/return`, {
        method: 'POST', headers: creditAuthHeaders(),
        body: JSON.stringify({items: [{menu_item_id: choice.key, quantity}], reason: reason || undefined, restock, idempotency_key: returnKey}),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 404 && !data?.error) throw new Error('Returns are not switched on for this cafe yet. Ask Hash support to update the booking service.');
      if (!response.ok || !data?.success) throw new Error(data?.error || data?.message || 'Could not return the item. Nothing was refunded.');
      const mode = METHODS.find(m => m[0] === (data.refund_mode || returnSale.mode_of_payment))?.[1] ?? 'cash';
      if (data.demo) {
        saveDemoReturn('sale', returnSale.id, choice.key, quantity);
        const id = returnSale.id;
        setSales(previous => previous.map(sale => sale.id !== id ? sale : {
          ...sale, returned: addReturn(sale.returned || {}, choice.key, quantity), refunded: Number(sale.refunded || 0) + refund,
        }));
        setMessage(`Demo: ${quantity}× ${choice.name} returned, give back ${inr(refund)} by ${mode}. Nothing is saved in the demo.`);
      } else {
        setMessage(`${quantity}× ${choice.name} returned. Give back ${inr(Number(data.refunded ?? refund))} by ${mode}.`);
        void loadSales(); void loadMenu();
      }
      setReturnSale(null);
    } catch (e) {
      setReturnError(e instanceof Error ? e.message : 'Could not return the item.');
    } finally {
      setReturnBusy(false);
    }
  };

  if (!vendorId) return <p className="p-4 text-sm">Select a cafe first.</p>;
  if (!allowed) return <p className="p-4 text-sm">You need booking access to sell food and drinks at the desk.</p>;

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="gaming-panel min-w-0 space-y-3 rounded-lg p-3 sm:p-4" aria-labelledby="meal-sale-menu">
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="meal-sale-menu" className="flex items-center gap-2 text-base font-semibold"><UtensilsCrossed className="h-4 w-4"/>Food &amp; drinks only</h2>
            <p className="text-xs text-muted-foreground">For a customer who isn’t playing. No gaming session is started. To add food to a session, use the session’s meals button.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadMenu()} disabled={menuLoading}><RefreshCw className="mr-1 h-3.5 w-3.5"/>Menu</Button>
        </header>
        {menuError && <div role="alert" className="rounded border border-amber-500/40 p-3 text-sm">{menuError} <Button variant="ghost" size="sm" onClick={() => void loadMenu()}>Retry</Button></div>}
        {menuLoading && !categories.length ? <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin"/>Loading menu…</p>
          : !categories.length && !menuError ? <p className="text-sm text-muted-foreground">No priced items yet. Add them in <a className="underline" href="/manage-extraservice">Food &amp; Extras</a>.</p>
          : <>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Menu category">
              {categories.map(c => <Button key={c.id} size="sm" variant={c.id === category ? 'default' : 'outline'} aria-pressed={c.id === category} onClick={() => setCategory(c.id)}>{c.name}</Button>)}
            </div>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {items.map(item => {
                const qty = quantityOf(cart, item.id);
                const out = item.stock_quantity != null && item.stock_quantity <= 0;
                return <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{item.name}</p>
                    <p className="text-xs text-muted-foreground">{inr(item.price)}{item.stock_quantity != null && ` · ${out ? 'Out of stock' : `${item.stock_quantity} left`}`}</p>
                  </div>
                  {qty === 0 ? <Button size="sm" variant="outline" disabled={out} onClick={() => change(item, 1)}>Add</Button>
                    : <div className="flex items-center gap-1">
                      <Button size="icon" variant="outline" className="h-8 w-8" aria-label={`One less ${item.name}`} onClick={() => change(item, qty - 1)}><Minus className="h-3.5 w-3.5"/></Button>
                      <span className="w-6 text-center text-sm tabular-nums" aria-live="polite">{qty}</span>
                      <Button size="icon" variant="outline" className="h-8 w-8" aria-label={`One more ${item.name}`} disabled={item.stock_quantity != null && qty >= item.stock_quantity} onClick={() => change(item, qty + 1)}><Plus className="h-3.5 w-3.5"/></Button>
                    </div>}
                </li>;
              })}
            </ul>
          </>}
      </section>

      <aside className="gaming-panel space-y-3 rounded-lg p-3 sm:p-4" aria-labelledby="meal-sale-bill">
        <h2 id="meal-sale-bill" className="flex items-center gap-2 text-base font-semibold"><ShoppingBag className="h-4 w-4"/>Bill</h2>
        {cart.length === 0 ? <p className="text-sm text-muted-foreground">Add items from the menu.</p>
          : <ul className="space-y-1 text-sm">{cart.map(line => <li key={line.item.id} className="flex justify-between gap-2"><span>{line.quantity}× {line.item.name}</span><span className="tabular-nums">{inr(Number(line.item.price) * line.quantity)}</span></li>)}</ul>}
        <div className="space-y-2" role="group" aria-labelledby="meal-sale-customer">
          <p id="meal-sale-customer" className="text-xs text-muted-foreground">Customer is optional. Search a gamer, or leave both empty for a walk-in.</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium">Name<Input value={name} maxLength={120} autoComplete="off" onChange={e => typeName(e.target.value)} placeholder="Walk-in customer" className="mt-1 h-9"/></label>
            <label className="text-xs font-medium">Phone or Member ID<Input value={phone} maxLength={16} autoComplete="off" onChange={e => typePhone(e.target.value)} className="mt-1 h-9"/></label>
          </div>
          {searchState === 'searching' && <p role="status" className="text-xs text-muted-foreground">Searching…</p>}
          {matches.length > 0 && <ul aria-label="Matching customers" className="max-h-44 overflow-auto rounded-md border text-sm">
            {matches.map(row => <li key={row.id}><button type="button" className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-muted/40" onClick={() => pick(row)}>
              <span className="min-w-0 truncate font-medium">{row.name}</span><span className="shrink-0 text-xs text-muted-foreground">{row.phone || 'No phone'}</span>
            </button></li>)}
          </ul>}
          {searchState === 'done' && !matches.length && <p role="status" className="text-xs text-muted-foreground">No saved gamer matches “{searchText}”. You can still record the sale.</p>}
          {searchState === 'failed' && <p role="status" className="text-xs text-amber-500">Customer search isn’t working right now. You can still record the sale.</p>}
          {typedCode && !codeMember && <p role="status" className="text-xs text-muted-foreground">{memberLoading ? 'Looking for this Member ID…' : 'No active member with this ID. You can still record the sale.'}</p>}
          {phone.trim() && !phoneToSave && !typedCode && <p className="text-xs text-muted-foreground">This isn’t a full phone number, so it won’t be saved with the sale.</p>}
        </div>
        {membership && <label className="flex items-center justify-between gap-2 rounded border border-emerald-500/40 px-2 py-1.5 text-xs">
          <span><b>{membership.plan.name} member</b>{membership.customer_name ? ` · ${membership.customer_name}` : ''} · {membership.plan.food_discount_percent}% off food{membership.birthday_month ? ' · Birthday month' : ''}</span>
          <input type="checkbox" checked={useMember} onChange={e => { setUseMember(e.target.checked); setRequestKey(newKey()); }} aria-label="Apply member discount"/>
        </label>}
        <label className="block text-xs font-medium">Discount (₹, optional)<Input value={discountText} inputMode="numeric" onChange={e => { setDiscountText(e.target.value); setRequestKey(newKey()); }} className="mt-1 h-9" aria-invalid={discount == null}/></label>
        {discount == null && <p role="alert" className="text-xs text-amber-500">Discount must be whole rupees, up to {inr(subtotal)}.</p>}
        <div className="space-y-1 border-t pt-2 text-sm">
          {!!(discount || memberDiscount) && <div className="flex justify-between text-muted-foreground"><span>Items</span><span>{inr(subtotal)}</span></div>}
          {!!discount && <div className="flex justify-between text-muted-foreground"><span>Discount</span><span>− {inr(discount)}</span></div>}
          {!!memberDiscount && <div className="flex justify-between text-emerald-500"><span>Member {memberPercent}% off</span><span>− {inr(memberDiscount)}</span></div>}
          <div className="flex justify-between text-base font-semibold"><span>To collect</span><span className="tabular-nums">{inr(total ?? subtotal)}</span></div>
          <p className="text-[11px] text-muted-foreground">If your cafe adds GST on top, the saved bill shows it.</p>
        </div>
        <div className="flex gap-2" role="group" aria-label="Payment method">
          {METHODS.map(([value, label]) => <Button key={value} size="sm" className="flex-1" variant={method === value ? 'default' : 'outline'} aria-pressed={method === value} onClick={() => { setMethod(value); setRequestKey(newKey()); }}>{label}</Button>)}
        </div>
        {method === 'split' && !!total && <SplitPaymentInput total={total} value={splitDraft} onChange={next => { setSplitDraft(next); setRequestKey(newKey()); }} disabled={busy}/>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {message && <p role="status" className="text-sm text-emerald-500">{message}</p>}
        <Button className="w-full" disabled={busy || !cart.length || total == null || Boolean(typedCode && memberLoading) || splitPending} onClick={() => void record()}>
          {busy ? <><Loader2 className="mr-2 h-4 w-4 animate-spin"/>Recording…</> : cart.length ? `Record sale${total != null ? ` · ${inr(total)}` : ''}` : 'Add an item to record a sale'}
        </Button>

        <div className="border-t pt-3">
          <div className="mb-2 flex items-center justify-between text-sm"><h3 className="font-medium">Today’s food-only sales</h3><span className="tabular-nums text-muted-foreground">{inr(todayTotal)}</span></div>
          {salesError && <p role="alert" className="text-xs text-amber-500">{salesError}</p>}
          {!salesError && !sales.length && <p className="text-xs text-muted-foreground">None yet today.</p>}
          <ul className="max-h-64 space-y-2 overflow-auto text-xs">
            {sales.map(sale => {
              const returnable = saleReturnables(sale.items, sale.returned);
              const backCount = returnable.reduce((sum, item) => sum + item.returned, 0);
              return <li key={sale.id} className="rounded border p-2">
                <div className="flex justify-between gap-2 font-medium"><span className="truncate">{sale.customer_name}</span><span className="tabular-nums">{inr(sale.collect - Number(sale.refunded || 0))}</span></div>
                <p className="text-muted-foreground">{saleSummary(sale.items)}</p>
                {sale.discount > 0 && <p className="text-muted-foreground">{inr(sale.subtotal)} − {inr(sale.discount)} discount</p>}
                {backCount > 0 && <p className="text-amber-500">Returned {returnable.filter(i => i.returned > 0).map(i => `${i.returned}× ${i.name}`).join(', ')}{sale.refunded ? ` · ${inr(sale.refunded)} back` : ''}</p>}
                <div className="flex items-center justify-between gap-2">
                  <p className="text-muted-foreground">{timeOf(sale.created_at)} · {METHODS.find(m => m[0] === sale.mode_of_payment)?.[1] ?? sale.mode_of_payment}{sale.staff_name ? ` · ${sale.staff_name}` : ''}</p>
                  {returnable.some(i => i.remaining > 0) && (
                    <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-[11px]" aria-label={`Return items from ${sale.customer_name}'s sale`} onClick={() => openReturn(sale)}>
                      <Undo2 className="h-3 w-3"/>Return
                    </Button>
                  )}
                </div>
              </li>;
            })}
          </ul>
        </div>
      </aside>
      <MealReturnDialog
        open={Boolean(returnSale)}
        choices={returnChoices}
        refundOf={(choice, quantity) => returnSale ? saleRefund(choice.unitPrice, quantity, returnSale.total, returnSale.refunded) : 0}
        note="This sale is paid: give the amount back to the customer. Items go back into stock."
        amountLabel="Give back"
        busy={returnBusy}
        error={returnError}
        onClose={() => setReturnSale(null)}
        onConfirm={submitReturn}
      />
    </div>
  );
}
