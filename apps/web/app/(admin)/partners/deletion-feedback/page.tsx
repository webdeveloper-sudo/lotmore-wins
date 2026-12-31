'use client';

import { useState } from 'react';
import { HeartCrack } from 'lucide-react';
import { PARTNER_DELETION_REASONS } from '@lotmorewins/validation';
import { PartnerTabs } from '@/components/admin/partner-tabs';
import { Badge, Tag } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { Panel, PanelHeader } from '@/components/ui/panel';
import { Pagination, SkeletonRows, TBody, TD, TH, THead, TR, Table, TableScroll } from '@/components/ui/table';
import { adminApi, useAdminQuery } from '@/lib/admin-client';
import { formatDate, formatNumber } from '@/lib/format';

const PAGE_SIZE = 50;
const REASON_LABEL: Record<string, string> = Object.fromEntries(PARTNER_DELETION_REASONS.map((r) => [r.code, r.label]));

/** How long someone was a partner, e.g. "3 months", "12 days". */
function tenure(joinedAt: string, deletedAt: string): string {
  const days = Math.max(0, Math.round((Date.parse(deletedAt) - Date.parse(joinedAt)) / 86_400_000));
  if (days >= 60) return `${Math.round(days / 30)} months`;
  return days === 1 ? '1 day' : `${days} days`;
}

/** Partners who deleted their account (Partner App or website) and why. No personal details are kept. */
export default function DeletionFeedbackPage() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useAdminQuery(() => adminApi.listAdminDeletionFeedback({ page, limit: PAGE_SIZE }), [page]);
  const rows = data?.data ?? null;
  const summary = data?.summary;
  const reasonTotal = summary ? Object.values(summary.reasonCounts).reduce((a, b) => a + b, 0) : 0;

  return (
    <>
      <PageHeader
        title="Deletion feedback"
        description="Partners who deleted their account in the Partner App or on the website, and the reasons they gave. Their personal details were erased; only the partner code is kept."
        meta={summary && <Tag className="tabular">{formatNumber(summary.total)} deleted · {formatNumber(summary.last30Days)} in 30 days</Tag>}
      />

      <PartnerTabs />

      {error && (
        <Alert tone="danger" className="mb-4" action={<Button size="sm" variant="secondary" onClick={reload}>Retry</Button>}>
          {error}
        </Alert>
      )}

      {summary && summary.total > 0 && (
        <Panel className="mb-6 animate-rise-in">
          <PanelHeader title="Why partners leave" description="Times each reason was picked (a partner can pick several)" />
          <div className="space-y-3 px-5 pb-5">
            {PARTNER_DELETION_REASONS.map((r) => {
              const count = summary.reasonCounts[r.code] ?? 0;
              const pct = reasonTotal > 0 ? Math.round((count / reasonTotal) * 100) : 0;
              return (
                <div key={r.code}>
                  <div className="mb-1 flex justify-between text-[13px]">
                    <span className="text-stone-700">{r.label}</span>
                    <span className="tabular text-stone-500">
                      {formatNumber(count)} · {pct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-stone-100">
                    <div className="h-2 rounded-full bg-maroon-700" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      <Panel className="animate-rise-in">
        {rows && rows.length === 0 && !loading ? (
          <EmptyState icon={HeartCrack} title="No deleted accounts" description="When a partner deletes their account, their reasons appear here." />
        ) : (
          <TableScroll>
            <Table className="min-w-[960px]">
              <THead>
                <tr>
                  <TH>Deleted</TH>
                  <TH>Partner code</TH>
                  <TH>Reasons</TH>
                  <TH>Comment</TH>
                  <TH>Partner for</TH>
                  <TH align="right">Balance given up</TH>
                  <TH>Where</TH>
                </tr>
              </THead>
              <TBody className={loading && rows ? 'opacity-60 transition-opacity' : undefined}>
                {!rows ? (
                  <SkeletonRows cols={7} rows={6} />
                ) : (
                  rows.map((r) => (
                    <TR key={r.id}>
                      <TD className="whitespace-nowrap text-stone-700">{formatDate(r.createdAt)}</TD>
                      <TD className="font-mono text-[12px] text-stone-800">{r.partnerCode}</TD>
                      <TD>
                        {r.reasons.length ? (
                          <div className="flex max-w-[280px] flex-wrap gap-1">
                            {r.reasons.map((code) => (
                              <Tag key={code}>{REASON_LABEL[code] ?? code}</Tag>
                            ))}
                          </div>
                        ) : (
                          <span className="text-stone-300">—</span>
                        )}
                      </TD>
                      <TD className="max-w-[320px] whitespace-pre-wrap text-[13px] text-stone-700">
                        {r.comment ?? <span className="text-stone-300">—</span>}
                      </TD>
                      <TD className="whitespace-nowrap text-stone-600">{tenure(r.joinedAt, r.createdAt)}</TD>
                      <TD align="right" className="tabular text-stone-900">
                        {formatNumber(r.balancePoints)} pts
                      </TD>
                      <TD>
                        <Badge tone={r.source === 'WEB' ? 'gold' : 'neutral'}>{r.source === 'WEB' ? 'Website' : 'App'}</Badge>
                      </TD>
                    </TR>
                  ))
                )}
              </TBody>
            </Table>
          </TableScroll>
        )}
        {data && (
          <Pagination
            page={data.meta.page}
            totalPages={data.meta.totalPages}
            total={data.meta.total}
            pageSize={PAGE_SIZE}
            onPage={setPage}
            noun="deletions"
          />
        )}
      </Panel>
    </>
  );
}
