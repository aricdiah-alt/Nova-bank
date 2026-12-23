import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { Check, Copy, Loader2, Trash2 } from "lucide-react";
import { ErrorBanner, SkeletonRows, SuccessBanner } from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { formatUsd } from "../../lib/format";
import { formatTxDateTime } from "../../lib/banking";
import type { PaymentLink } from "../../lib/types";
import {
  AdminSectionHeader,
  ConfirmInline,
  CountBadge,
  DetailField,
  EmptyState,
  SearchBox,
  StatusFilter,
  StatusPill,
  cardClass,
  customerLabel,
  customerName,
  setupErrorMessage,
  smallButtonClass,
  smallDangerButtonClass,
  useProfiles,
} from "./shared";

/**
 * Admin view of every customer payment link. Admins can copy a link,
 * switch it on or off, or delete it. Reading and changing other
 * customers' links is admin-only, enforced by row-level security.
 */
export default function PaymentLinksAdmin() {
  const { profileMap } = useProfiles();
  const [links, setLinks] = useState<PaymentLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = requireSupabase();
      const { data, error: queryError } = await supabase
        .from("payment_links")
        .select("*")
        .order("created_at", { ascending: false });
      if (queryError) throw queryError;
      setLinks((data as PaymentLink[] | null) ?? []);
    } catch (err) {
      setError(setupErrorMessage(err, "Could not load payment links."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleLinks = useMemo(() => {
    const term = search.trim().toLowerCase();
    return links.filter((link) => {
      if (statusFilter === "active" && !link.is_active) return false;
      if (statusFilter === "inactive" && link.is_active) return false;
      if (!term) return true;
      const owner = profileMap.get(link.user_id);
      const haystack = [
        customerLabel(owner),
        link.payee_name,
        link.slug,
        link.description ?? "",
        link.account_number,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [links, profileMap, search, statusFilter]);

  const {
    pageItems: pagedLinks,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visibleLinks, 10, `${search}|${statusFilter}`);

  async function handleCopy(link: PaymentLink) {
    setError(null);
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/pay/${link.slug}`,
      );
      setCopiedId(link.id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === link.id ? null : current));
      }, 2000);
    } catch {
      setError(
        `Could not copy automatically. The link is ${window.location.origin}/pay/${link.slug}`,
      );
    }
  }

  async function handleToggle(link: PaymentLink) {
    setTogglingId(link.id);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      const { error: updateError } = await supabase
        .from("payment_links")
        .update({ is_active: !link.is_active })
        .eq("id", link.id);
      if (updateError) throw updateError;
      setLinks((current) =>
        current.map((item) =>
          item.id === link.id
            ? { ...item, is_active: !item.is_active }
            : item,
        ),
      );
      setSuccess(
        link.is_active
          ? `Payment link /pay/${link.slug} is now inactive. Anyone opening it cannot pay through it.`
          : `Payment link /pay/${link.slug} is active again.`,
      );
    } catch (err) {
      setError(setupErrorMessage(err, "Could not update this payment link."));
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(link: PaymentLink) {
    setDeletingId(link.id);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      const { error: deleteError } = await supabase
        .from("payment_links")
        .delete()
        .eq("id", link.id);
      if (deleteError) throw deleteError;
      setLinks((current) => current.filter((item) => item.id !== link.id));
      setConfirmDeleteId(null);
      setSuccess(`Deleted payment link /pay/${link.slug}.`);
    } catch (err) {
      setError(setupErrorMessage(err, "Could not delete this payment link."));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      <AdminSectionHeader
        title="Payment links"
        subtitle="Every payment link customers have created. Switch a link off to stop payments through it, or delete it for good."
      >
        <CountBadge>
          {links.length} {links.length === 1 ? "link" : "links"}
        </CountBadge>
      </AdminSectionHeader>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search owner, payee, slug or description"
          label="Search payment links"
        />
        <StatusFilter
          value={statusFilter}
          onChange={setStatusFilter}
          label="Filter payment links by status"
          options={[
            { value: "all", label: "All links" },
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
          ]}
        />
      </div>

      {success && <SuccessBanner>{success}</SuccessBanner>}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : visibleLinks.length === 0 && !error ? (
        <EmptyState
          title={links.length === 0 ? "No payment links yet" : "No links match"}
          body={
            links.length === 0
              ? "When customers create payment links, they will appear here."
              : "Try a different search or status filter."
          }
        />
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedLinks.map((link) => {
              const owner = profileMap.get(link.user_id);
              return (
                <li key={link.id} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900 dark:text-white">
                        {link.payee_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        Owner: {customerName(owner)}
                        {owner && owner.full_name ? ` (${owner.email})` : ""}
                      </p>
                    </div>
                    <StatusPill status={link.is_active ? "active" : "inactive"} />
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <DetailField label="Amount">
                      {link.amount === null
                        ? "Any amount"
                        : formatUsd(Number(link.amount))}
                    </DetailField>
                    <DetailField label="Account number">
                      {link.account_number}
                    </DetailField>
                    <DetailField label="Created">
                      {formatTxDateTime(link.created_at)}
                    </DetailField>
                    <DetailField label="Description">
                      {link.description?.trim() || "None"}
                    </DetailField>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 truncate rounded-full bg-slate-100 px-4 py-2.5 font-mono text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      /pay/{link.slug}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(link)}
                      className={smallButtonClass}
                    >
                      {copiedId === link.id ? (
                        <Check className="h-4 w-4" aria-hidden />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden />
                      )}
                      {copiedId === link.id ? "Copied" : "Copy link"}
                    </button>
                  </div>

                  <div className="mt-3">
                    {confirmDeleteId === link.id ? (
                      <ConfirmInline
                        danger
                        busy={deletingId === link.id}
                        confirmLabel="Delete link"
                        message={`Delete /pay/${link.slug} for ${customerLabel(owner)}? The link stops working straight away and this cannot be undone. Payments already made through it are not affected.`}
                        onConfirm={() => void handleDelete(link)}
                        onCancel={() => setConfirmDeleteId(null)}
                      />
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={togglingId === link.id}
                          onClick={() => void handleToggle(link)}
                          className={smallButtonClass}
                        >
                          {togglingId === link.id && (
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden
                            />
                          )}
                          {link.is_active ? "Deactivate" : "Activate"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(link.id)}
                          className={smallDangerButtonClass}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="Payment links"
          />
        </div>
      )}
    </div>
  );
}
