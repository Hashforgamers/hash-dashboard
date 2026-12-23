"use client";

import { PrivatePin } from "@/app/components/private-pin";
import { PageHeader } from "@/app/components/page-header";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMemo, useState } from "react";
import { DashboardLayout } from "../../(layout)/dashboard-layout";
import { useAccess } from "@/app/context/AccessContext";
import { Permission, StaffRole } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Copy, KeyRound, Mail, Phone, RefreshCw, Shield, Sparkles, UserCog, Users } from "lucide-react";
import { toast } from "sonner";
import { FieldError, invalidProps } from "@/components/ui/field-error";
import { emailError, nameError, normalizeIndianMobile, phoneError, pinError, sanitizePhoneInput } from "@/lib/validation";

const ROLE_ORDER: StaffRole[] = ["owner", "manager", "staff"];
const STAFF_ACTION_LABELS: Record<"role" | "toggle" | "remove" | "pin" | "contact", string> = {
  role: "Updating role…",
  contact: "Saving contact…",
  toggle: "Updating…",
  remove: "Removing…",
  pin: "Saving PIN…",
};

const SERVICE_PERMISSION_MAP: Array<{
  label: string;
  permission: Permission;
  section: "Operations" | "Analytics" | "Admin";
}> = [
  { label: "Front Desk", permission: "dashboard.view", section: "Operations" },
  { label: "Gaming Stations", permission: "gaming.manage", section: "Operations" },
  { label: "PC Kiosk", permission: "pc.kiosk", section: "Operations" },
  { label: "PS TV", permission: "tv.manage", section: "Operations" },
  { label: "PC Remote Control & Files", permission: "pc.control", section: "Operations" },
  { label: "Unlock Whole PC", permission: "pc.unlock", section: "Operations" },
  { label: "Manage Booking", permission: "booking.manage", section: "Operations" },
  { label: "Extra Services", permission: "extras.manage", section: "Operations" },
  { label: "Shop", permission: "store.manage", section: "Operations" },
  { label: "Passes", permission: "passes.manage", section: "Operations" },
  { label: "Games", permission: "games.manage", section: "Operations" },
  { label: "Tournaments", permission: "tournaments.manage", section: "Operations" },
  { label: "Know Your Gamers", permission: "gamers.view", section: "Analytics" },
  { label: "Reviews", permission: "reviews.manage", section: "Analytics" },
  { label: "Transaction Report", permission: "transactions.view", section: "Analytics" },
  { label: "Pricing & Offers", permission: "pricing.manage", section: "Admin" },
  { label: "Cafe Wallet Top-ups & Shifts", permission: "wallet.topup", section: "Operations" },
  { label: "Cafe Wallet Reversals", permission: "wallet.refund", section: "Admin" },
  { label: "Cafe Wallet Adjustments", permission: "wallet.adjust", section: "Admin" },
  { label: "Gamers Credit", permission: "credit.manage", section: "Admin" },
  { label: "My Account", permission: "account.manage", section: "Admin" },
  { label: "Subscription", permission: "subscription.manage", section: "Admin" },
  { label: "Select Cafe", permission: "cafe.switch", section: "Admin" },
  { label: "Employee Access", permission: "staff.manage", section: "Admin" },
];

export default function EmployeeAccessPage() {
  const [editingPin,setEditingPin] = useState<string|null>(null);
  const [newPin,setNewPin] = useState("");
  const {
    can,
    staffProfiles,
    createStaff,
    setRole,
    toggleStaffActive,
    removeStaff,
    activeStaff,
    rolePermissions,
    setRolePermission,
    resetRolePermissions,
    updateStaffPin,
    updateStaffContact,
  } = useAccess();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [editingContact, setEditingContact] = useState<string | null>(null);
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [role, setRoleState] = useState<StaffRole>("staff");
  const [lastCreatedPin, setLastCreatedPin] = useState<string | null>(null);
  const [lastCreatedName, setLastCreatedName] = useState<string>("");
  const [isCreating, setIsCreating] = useState(false);
  const [isResettingPermissions, setIsResettingPermissions] = useState(false);
  const [pendingPermissionKey, setPendingPermissionKey] = useState<string | null>(null);
  const [pendingStaffAction, setPendingStaffAction] = useState<Record<string, "role" | "toggle" | "remove" | "pin" | "contact">>({});
  const hasContact = Boolean(phone.trim() || email.trim());
  // Format errors show as soon as something is typed; empty required fields only keep Add disabled.
  const nameErr = name.trim() ? nameError(name, { label: "Name" }) : null;
  const phoneErr = phoneError(phone, { required: false });
  const emailErr = emailError(email, { required: false });
  const canCreate = Boolean(name.trim()) && hasContact && !nameErr && !phoneErr && !emailErr;
  const contactPhoneErr = phoneError(contactPhone, { required: false });
  const contactEmailErr = emailError(contactEmail, { required: false });
  const canSaveContact = Boolean(contactPhone.trim() || contactEmail.trim()) && !contactPhoneErr && !contactEmailErr;
  const newPinErr = newPin.length === 4 ? pinError(newPin) : null;

  const serviceSections = useMemo(() => {
    return {
      Operations: SERVICE_PERMISSION_MAP.filter((item) => item.section === "Operations"),
      Analytics: SERVICE_PERMISSION_MAP.filter((item) => item.section === "Analytics"),
      Admin: SERVICE_PERMISSION_MAP.filter((item) => item.section === "Admin"),
    };
  }, []);

  const handleCreate = async () => {
    setIsCreating(true);
    try {
      if (!canCreate) return;
      const result = await createStaff({ name: name.trim().replace(/\s+/g, " "), role, phone: phone.trim() ? normalizeIndianMobile(phone) || "" : "", email: email.trim().toLowerCase() });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }

      setLastCreatedPin(result.generatedPin || null);
      setLastCreatedName(name.trim());
      toast.success("Employee added. Use Show to view their PIN.");
      setName("");
      setPhone("");
      setEmail("");
      setRoleState("staff");
    } finally {
      setIsCreating(false);
    }
  };

  const handleResetPermissions = async () => {
    try {
      setIsResettingPermissions(true);
      await resetRolePermissions();
      toast.success("Role permissions reset");
    } catch (e: any) {
      toast.error(e?.message || "Failed to reset permissions");
    } finally {
      setIsResettingPermissions(false);
    }
  };

  const handleSetRole = async (staffId: string, value: StaffRole) => {
    try {
      setPendingStaffAction((prev) => ({ ...prev, [staffId]: "role" }));
      await setRole(staffId, value);
      toast.success("Role updated");
    } catch (e: any) {
      toast.error(e?.message || "Failed to update role");
    } finally {
      setPendingStaffAction((prev) => {
        const next = { ...prev };
        delete next[staffId];
        return next;
      });
    }
  };

  const handleToggleStaff = async (staffId: string) => {
    try {
      setPendingStaffAction((prev) => ({ ...prev, [staffId]: "toggle" }));
      await toggleStaffActive(staffId);
      toast.success("Staff status updated");
    } catch (e: any) {
      toast.error(e?.message || "Failed to update staff status");
    } finally {
      setPendingStaffAction((prev) => {
        const next = { ...prev };
        delete next[staffId];
        return next;
      });
    }
  };

  const handleRemoveStaff = async (staffId: string) => {
    try {
      setPendingStaffAction((prev) => ({ ...prev, [staffId]: "remove" }));
      await removeStaff(staffId);
      toast.success("Staff removed");
    } catch (e: any) {
      toast.error(e?.message || "Failed to remove staff");
    } finally {
      setPendingStaffAction((prev) => {
        const next = { ...prev };
        delete next[staffId];
        return next;
      });
    }
  };

  const handleChangePin = async (staffId: string, entered: string) => {
    if (!entered) return;
    const pin = entered.trim();
    const pinProblem = pinError(pin);
    if (pinProblem) {
      toast.error(pinProblem);
      return;
    }
    const duplicateStaff = staffProfiles.find(
      (staff) => staff.id !== staffId && (staff.pinCode || "").trim() === pin
    );
    if (duplicateStaff) {
      const message = "This PIN is already assigned. Please use a different PIN.";
      toast.error(message);
      window.alert(message);
      return;
    }

    setPendingStaffAction((prev) => ({ ...prev, [staffId]: "pin" }));
    const loadingToastId = toast.loading("Updating PIN…");
    try {
      const result = await updateStaffPin(staffId, pin);
      if (!result.ok) {
        const message = result.message || "Failed to update PIN";
        toast.error(message);
        window.alert(message);
        return;
      }
      toast.success("PIN updated");
      setEditingPin(null);setNewPin("");
    } catch (e: any) {
      const message = e?.message || "Failed to update PIN";
      toast.error(message);
      window.alert(message);
    } finally {
      toast.dismiss(loadingToastId);
      setPendingStaffAction((prev) => {
        const next = { ...prev };
        delete next[staffId];
        return next;
      });
    }
  };

  const openContactEditor = (staffId: string) => {
    const staff = staffProfiles.find((s) => s.id === staffId);
    setContactPhone(staff?.phone || "");
    setContactEmail(staff?.email || "");
    setEditingContact(staffId);
  };

  const closeContactEditor = () => {
    setEditingContact(null);
    setContactPhone("");
    setContactEmail("");
  };

  const handleSaveContact = async (staffId: string) => {
    setPendingStaffAction((prev) => ({ ...prev, [staffId]: "contact" }));
    try {
      if (!canSaveContact) return;
      const result = await updateStaffContact(staffId, {
        phone: contactPhone.trim() ? normalizeIndianMobile(contactPhone) || "" : "",
        email: contactEmail.trim().toLowerCase(),
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Contact updated");
      closeContactEditor();
    } finally {
      setPendingStaffAction((prev) => {
        const next = { ...prev };
        delete next[staffId];
        return next;
      });
    }
  };

  const renderContact = (staff: { phone?: string | null; email?: string | null }) => {
    if (!staff.phone && !staff.email) {
      return <span className="text-xs font-normal text-amber-300/90">No phone or email yet</span>;
    }
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-normal text-muted-foreground">
        {staff.phone && (
          <span className="inline-flex items-center gap-1">
            <Phone className="h-3 w-3 shrink-0" />
            {staff.phone}
          </span>
        )}
        {staff.email && (
          <span className="inline-flex min-w-0 items-center gap-1">
            <Mail className="h-3 w-3 shrink-0" />
            <span className="truncate">{staff.email}</span>
          </span>
        )}
      </span>
    );
  };

  const handleSetRolePermission = async (roleKey: StaffRole, permission: Permission, enabled: boolean) => {
    try {
      setPendingPermissionKey(`${roleKey}:${permission}`);
      await setRolePermission(roleKey, permission, enabled);
      toast.success("Saved. Signed-in staff get it within a minute.");
    } catch (e: any) {
      toast.error(e?.message || "Failed to update permission");
    } finally {
      setPendingPermissionKey(null);
    }
  };

  const copyPin = async (pin: string) => {
    try {
      await navigator.clipboard.writeText(pin);
      toast.success("PIN copied");
    } catch {
      toast.error("Unable to copy PIN");
    }
  };

  if (!can("staff.manage")) {
    return (
      <DashboardLayout>
        <div className="flex h-full min-h-[220px] items-center justify-center">
          <div className="w-full max-w-xl rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-center">
            <h2 className="text-xl font-semibold text-red-200">Owner Access Required</h2>
            <p className="mt-2 text-sm text-red-100/80">
              Only owner role can manage employee onboarding and permissions.
            </p>
          </div>
        </div>
    </DashboardLayout>
    );
  }

  return (
    <DashboardLayout contentScroll="page">
      <div className="access-scope dashboard-module dashboard-page-shell">
        <PageHeader title="Team Access" actions={
          <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-1 text-xs text-muted-foreground">
            <Shield className="h-3.5 w-3.5" />
            Signed in as {activeStaff?.name || "Owner"} · {activeStaff?.role || "owner"}
          </span>
        } />

        <Tabs defaultValue="add-employee" className="flex flex-col">
          <TabsList className="gaming-panel h-auto w-full shrink-0 gap-1 overflow-x-auto rounded-lg border border-white/10 bg-white/[0.06] p-1 sm:w-fit">
            <TabsTrigger
              value="add-employee"
              className="rounded-md px-4 py-2 text-xs font-semibold data-[state=active]:bg-white/[0.14] data-[state=active]:text-white"
            >
              Add Employee
            </TabsTrigger>
            <TabsTrigger
              value="service-mapping"
              className="rounded-md px-4 py-2 text-xs font-semibold data-[state=active]:bg-white/[0.14] data-[state=active]:text-white"
            >
              Role to Service Mapping
            </TabsTrigger>
          </TabsList>

          <TabsContent
            value="add-employee"
            className="mt-4 data-[state=inactive]:hidden data-[state=active]:flex data-[state=active]:flex-col data-[state=active]:gap-3"
          >
            <div className="gaming-panel rounded-lg p-4">
              <h2 className="dash-title !text-sm">Add Employee</h2>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-12">
                <div className="space-y-1 xl:col-span-3">
                  <Label htmlFor="staff-name">Employee Name</Label>
                  <Input
                    id="staff-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Akash"
                    maxLength={60}
                    disabled={isCreating}
                    className="border-border bg-card"
                    {...invalidProps(nameErr, "staff-name-error")}
                  />
                  <FieldError id="staff-name-error" message={nameErr} />
                </div>
                <div className="space-y-1 xl:col-span-3">
                  <Label htmlFor="staff-phone">Phone Number</Label>
                  <Input
                    id="staff-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="off"
                    value={phone}
                    onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                    placeholder="e.g. 98765 43210"
                    disabled={isCreating}
                    className="border-border bg-card"
                    {...invalidProps(phoneErr, "staff-phone-error")}
                  />
                  <FieldError id="staff-phone-error" message={phoneErr} />
                </div>
                <div className="space-y-1 xl:col-span-3">
                  <Label htmlFor="staff-email">Email</Label>
                  <Input
                    id="staff-email"
                    type="email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. akash@gmail.com"
                    maxLength={254}
                    disabled={isCreating}
                    className="border-border bg-card"
                    {...invalidProps(emailErr, "staff-email-error")}
                  />
                  <FieldError id="staff-email-error" message={emailErr} />
                </div>
                <div className="space-y-1 xl:col-span-2">
                  <Label>Role</Label>
                  <Select value={role} onValueChange={(value: StaffRole) => setRoleState(value)} disabled={isCreating}>
                    <SelectTrigger className="border-border bg-card">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="staff">Staff</SelectItem>
                      <SelectItem value="manager">Manager</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end xl:col-span-1">
                  <Button className="w-full" onClick={() => handleCreate()} disabled={!canCreate || isCreating}>
                    {isCreating ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <UserCog className="mr-2 h-4 w-4" />}
                    {isCreating ? "Adding…" : "Add"}
                  </Button>
                </div>
              </div>

              <div className="mt-3 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-primary" />
                  PIN is auto-generated in the background when an employee is created.
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 text-primary" />
                  Add a phone number or email (at least one) so employees with the same name can be told apart.
                </div>
              </div>

              {lastCreatedPin && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm">
                  <div className="text-emerald-200">
                    <span className="font-semibold">{lastCreatedName}</span> PIN: <PrivatePin key={lastCreatedPin} value={lastCreatedPin}/>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => copyPin(lastCreatedPin)}>
                    <Copy className="mr-2 h-3.5 w-3.5" />
                    Copy PIN
                  </Button>
                </div>
              )}
            </div>

            <div className="dashboard-table-shell min-h-0 flex-1 overflow-hidden rounded-lg">
              <div className="hidden grid-cols-12 border-b border-white/10 px-3 py-2 text-xs font-semibold text-muted-foreground xl:grid">
                <div className="col-span-3">Employee</div>
                <div className="col-span-2">Role</div>
                <div className="col-span-1">Status</div>
                <div className="col-span-2">PIN</div>
                <div className="col-span-4 text-right">Actions</div>
              </div>

              <div className="h-full overflow-y-auto">
                {staffProfiles.length === 0 ? (
                  <div className="px-3 py-6 text-sm text-muted-foreground">No employees added for this cafe yet.</div>
                ) : (
                  staffProfiles.map((staff) => (
                    <div key={staff.id} className="border-b border-border p-3 text-sm text-foreground xl:px-3 xl:py-2">
                      <div className="flex items-start gap-2 font-medium xl:hidden">
                        <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <div className="truncate">{staff.name}</div>
                          {renderContact(staff)}
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-3 xl:mt-0 xl:grid-cols-12 xl:items-center">
                        <div className="hidden min-w-0 xl:col-span-3 xl:flex xl:items-start xl:gap-2 xl:font-medium">
                          <Users className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          <div className="min-w-0">
                            <div className="truncate">{staff.name}</div>
                            {renderContact(staff)}
                          </div>
                        </div>

                        <div className="xl:col-span-2">
                          <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground xl:hidden">Role</p>
                          <Select
                            value={staff.role}
                            onValueChange={(value: StaffRole) => void handleSetRole(staff.id, value)}
                            disabled={Boolean(pendingStaffAction[staff.id])}
                          >
                            <SelectTrigger className="h-8 border-border bg-card">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="staff">Staff</SelectItem>
                              <SelectItem value="manager">Manager</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="min-w-0 xl:col-span-1">
                          <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground xl:hidden">Status</p>
                          <Badge
                            className={staff.isActive ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200" : "border-red-400/30 bg-red-500/10 text-red-200"}
                          >
                            {staff.isActive ? "Active" : "Disabled"}
                          </Badge>
                        </div>

                        <div className="xl:col-span-2">
                          <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground xl:hidden">PIN</p>
                          <div className="flex min-w-0 items-center gap-1 tracking-wider text-foreground">
                            {staff.pinCode ? <PrivatePin key={`${staff.id}:${staff.pinCode}`} value={staff.pinCode}/> : "Not set"}
                            {staff.pinCode && (
                              <button
                                type="button"
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-white/5 hover:text-primary"
                                aria-label={`Copy PIN for ${staff.name}`}
                                onClick={() => copyPin(staff.pinCode as string)}
                                disabled={Boolean(pendingStaffAction[staff.id])}
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="min-w-0 xl:col-span-4">
                          {pendingStaffAction[staff.id] && (
                            <span className="mb-2 inline-block text-xs text-primary">{STAFF_ACTION_LABELS[pendingStaffAction[staff.id]]}</span>
                          )}
                          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center xl:justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void handleToggleStaff(staff.id)}
                              disabled={Boolean(pendingStaffAction[staff.id])}
                            >
                              {pendingStaffAction[staff.id] === "toggle" ? "Updating…" : staff.isActive ? "Disable" : "Enable"}
                            </Button>
                            <Button
                              variant="destructive"
                              size="sm"
                              onClick={() => void handleRemoveStaff(staff.id)}
                              disabled={Boolean(pendingStaffAction[staff.id])}
                            >
                              {pendingStaffAction[staff.id] === "remove" ? "Removing…" : "Remove"}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => openContactEditor(staff.id)}
                              disabled={Boolean(pendingStaffAction[staff.id])}
                            >
                              {pendingStaffAction[staff.id] === "contact" ? "Saving…" : "Edit contact"}
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {setEditingPin(staff.id);setNewPin("");}}
                              disabled={Boolean(pendingStaffAction[staff.id])}
                            >
                              {pendingStaffAction[staff.id] === "pin" ? (
                                <>
                                  <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" />
                                  Saving…
                                </>
                              ) : (
                                "Change PIN"
                              )}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent
            value="service-mapping"
            className="mt-4 min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-muted/40 data-[state=inactive]:hidden data-[state=active]:flex data-[state=active]:flex-col"
          >
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <h2 className="dash-title !text-sm">Role to Service Mapping</h2>
              <div className="flex items-center gap-3">
                {pendingPermissionKey && !isResettingPermissions && (
                  <span className="inline-flex items-center text-xs text-primary">
                    <RefreshCw className="mr-1.5 h-3 w-3 animate-spin" />
                    Saving permission changes…
                  </span>
                )}
                <Button size="sm" variant="outline" onClick={() => handleResetPermissions()} disabled={isResettingPermissions}>
                  <RefreshCw className={`mr-2 h-3.5 w-3.5 ${isResettingPermissions ? "animate-spin" : ""}`} />
                  {isResettingPermissions ? "Resetting..." : "Reset Default"}
                </Button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {Object.entries(serviceSections).map(([section, items]) => (
                <div key={section} className="mb-4 rounded-lg border border-border bg-card">
                  <div className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-primary">
                    {section}
                  </div>

                  <div className="hidden grid-cols-12 border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid">
                    <div className="col-span-6">Service</div>
                    <div className="col-span-2 text-center">Owner</div>
                    <div className="col-span-2 text-center">Manager</div>
                    <div className="col-span-2 text-center">Staff</div>
                  </div>

                  {items.map((item) => (
                    <div key={`${item.permission}-${item.label}`} className="border-b border-border px-3 py-2 text-sm md:grid md:grid-cols-12 md:items-center">
                      <div className="text-foreground md:col-span-6">{item.label}</div>

                      <div className="mt-2 grid grid-cols-3 gap-2 md:col-span-6 md:mt-0 md:contents">
                        {ROLE_ORDER.map((roleKey) => {
                        const checked = rolePermissions[roleKey].includes(item.permission);
                        const isOwner = roleKey === "owner";

                        return (
                          <div key={`${item.permission}-${roleKey}`} className="flex flex-col items-center gap-1 md:col-span-2 md:flex-row md:justify-center">
                            <span className="text-xs uppercase tracking-wide text-muted-foreground md:hidden">{roleKey}</span>
                            <Switch
                              checked={checked}
                              disabled={isOwner || isResettingPermissions || pendingPermissionKey !== null}
                              onCheckedChange={(enabled) => void handleSetRolePermission(roleKey, item.permission, enabled)}
                            />
                          </div>
                        );
                      })}
                      </div>
                    </div>
                  ))}
                </div>
              ))}

              <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                Owner toggles are locked by design. Manager and Staff permissions are editable per cafe and
                apply to everyone with that role, including people already signed in (within a minute). PC Remote Control
                and Unlock Whole PC also need PC Kiosk. Unlock Whole PC opens the full Windows desktop without the
                lock screen, session or PIN, so give it only to people you trust.
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
      <Dialog open={Boolean(editingPin)} onOpenChange={open=>{if(!open){setEditingPin(null);setNewPin('');}}}>
        <DialogContent className="sm:max-w-sm"><DialogHeader><DialogTitle>Change staff PIN</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">Choose a unique 4-digit PIN for this staff member.</p><PrivatePin value={newPin} onChange={setNewPin}/><FieldError message={newPinErr}/><div className="flex justify-end gap-2"><Button variant="outline" onClick={()=>{setEditingPin(null);setNewPin('');}}>Cancel</Button><Button disabled={newPin.length!==4||Boolean(newPinErr)||Boolean(editingPin&&pendingStaffAction[editingPin])} onClick={()=>{if(editingPin)void handleChangePin(editingPin,newPin);}}>Save PIN</Button></div></DialogContent>
      </Dialog>
      <Dialog open={Boolean(editingContact)} onOpenChange={(open) => { if (!open) closeContactEditor(); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit contact</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {staffProfiles.find((s) => s.id === editingContact)?.name || "Employee"} needs a phone number or email (at least one).
          </p>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="contact-phone">Phone Number</Label>
              <Input id="contact-phone" type="tel" inputMode="tel" value={contactPhone} onChange={(e) => setContactPhone(sanitizePhoneInput(e.target.value))} placeholder="e.g. 98765 43210" className="border-border bg-card" {...invalidProps(contactPhoneErr, "contact-phone-error")} />
              <FieldError id="contact-phone-error" message={contactPhoneErr} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="contact-email">Email</Label>
              <Input id="contact-email" type="email" maxLength={254} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="e.g. akash@gmail.com" className="border-border bg-card" {...invalidProps(contactEmailErr, "contact-email-error")} />
              <FieldError id="contact-email-error" message={contactEmailErr} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={closeContactEditor}>Cancel</Button>
            <Button
              disabled={!canSaveContact || Boolean(editingContact && pendingStaffAction[editingContact])}
              onClick={() => { if (editingContact) void handleSaveContact(editingContact); }}
            >
              Save contact
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
