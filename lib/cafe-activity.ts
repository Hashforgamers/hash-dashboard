import {rupees} from './cafe-api';
export const activityLabel = (action:string) => ({
  'shift.opened':'Shift started', 'shift.closed':'Shift ended',
  'session.login':'Staff signed in', 'session.logout':'Staff signed out', 'session.expired':'Staff session expired',
  'payment_policy.updated':'Payment settings changed', 'wallet.adjusted':'Wallet balance corrected',
  'payment.edited':'Payment edited', 'payment.discarded':'Transaction discarded', 'payment.restored':'Discarded transaction added back',
  'food.ordered':'Food order placed', 'food.collected':'Food payment collected',
  topup:'Wallet top-up', capture:'Gaming payment', refund:'Payment reversed', adjustment:'Balance correction',
  'managed_account.created':'Managed account created', 'managed_account.updated':'Managed account edited',
  'managed_account.password_reset':'Managed account password reset', 'managed_account.password_changed':'Player changed password at PC',
  'managed_account.locked':'Managed account locked (wrong passwords)', 'managed_account.deleted':'Kid account deleted',
  'session.renewed':'Staff session renewed', 'shift.cash_drop':'Cash handed over',
  'menu.added':'Food item added', 'menu.edited':'Food item edited', 'menu.deleted':'Food item deleted',
  'menu.hidden':'Food item switched off', 'menu.shown':'Food item put back on the menu', 'menu.stock_changed':'Stock changed',
  'menu.category_added':'Food category added', 'menu.category_deleted':'Food category deleted',
  'booking.created':'Booking made', 'booking.cancelled':'Booking cancelled', 'booking.no_show':'Marked no-show',
  'booking.moved':'Moved to another station', 'booking.players':'Players changed', 'booking.changed':'Booking changed',
  'booking.extra_time':'Extra time added', 'booking.time_rounded_off':'Extra time rounded off', 'booking.food_added':'Food added to booking',
  'booking.accepted':'Booking request accepted', 'booking.rejected':'Booking request declined',
  'session.started':'Session started', 'session.moved':'Moved to another PC', 'session.extended':'Session extended', 'session.ended':'Session ended', 'session.ended_early':'Session ended early',
  'payment.collected':'Payment collected', 'pc.command':'PC command sent', 'pc.remote_control':'PC remote control opened',
  'pass.created':'Pass created', 'pass.changed':'Pass changed', 'pass.deleted':'Pass deleted', 'pass.redeemed':'Pass used',
  'pricing.changed':'Prices or offers changed', 'staff.changed':'Team access changed',
  'station.added':'Station added', 'station.changed':'Station changed', 'station.deleted':'Station deleted',
  'games.changed':'Games changed', 'hours.changed':'Opening hours changed', 'photos.changed':'Cafe photos changed',
  'bank.changed':'Bank or payout details changed', 'gamer.added':'Gamer added',
  reserve:'Amount held for gaming', release:'Hold released', food_collection:'Food payment',
}[action] || action.replaceAll('_',' ').replaceAll('.',' '));
export function activityDetails(value:unknown):string {
  const details=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
  if(details.before&&details.after) return 'Cafe payment options updated';
  // Pricing and team rows keep the web request they came from: "method" there is not a payment method.
  if(details.path) return details.changes&&typeof details.changes==='object'?`Changed: ${Object.keys(details.changes).join(', ').replaceAll('_',' ')||'—'}`:'—';
  const labels:Record<string,string>={item:'Item',category:'Category',items:'Items',name:'Name',change:'Change',price:'Price (₹)',stock:'Stock',quantity:'Quantity',status:'Status',date:'Date',station:'Station',note:'Note',customer:'Customer',from:'Was',to:'Now',opening_cash:'Starting cash',counted_cash:'Counted cash',expected_cash:'Expected cash',discrepancy:'Cash difference',upi_receipts:'UPI received',amount:'Amount',reason:'Reason',method:'Payment method',minutes:'Minutes',booking_id:'Booking',order_id:'Order',session_id:'Session',username:'PC username',user_id:'Hash ID',fields:'Changed'};
  return Object.entries(labels).filter(([key])=>details[key]!=null).map(([key,label])=>{
    const value=details[key];
    const money=['opening_cash','counted_cash','expected_cash','discrepancy','upi_receipts','amount'].includes(key);
    return `${label}: ${money&&typeof value==='number'?rupees(value):value==='cafe_upi'?'Cafe UPI':String(value)}`;
  }).join(' · ') || '—';
}
export function downloadActivityCsv(rows:(string|number)[][],filename='cafe-activity.csv') {
  const csv=rows.map(row=>row.map(value=>{
    let text=String(value);if(/^[\s]*[=+@-]/.test(text))text="'"+text;
    return '"'+text.replaceAll('"','""')+'"';
  }).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8;'}));
  const link=document.createElement('a');link.href=url;link.download=filename;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
