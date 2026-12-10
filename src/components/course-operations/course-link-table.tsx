import type { ReactNode } from "react";
import { CornerDownRight, Link2, Loader2 } from "lucide-react";
import { LinkActions } from "@/components/course-operations/link-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type CourseLinkAddress = {
  id: string;
  value: string;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  openDisabled?: boolean;
  placeholder?: string;
  status?: string;
};

export function CourseLinkTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Table aria-label={label} className="min-w-[55rem] table-fixed @min-[896px]/editor:min-w-[40rem] [&_[data-slot=table-row]]:border-b-0">
      <colgroup>
        <col className="w-48 @min-[896px]/editor:w-40" />
        <col />
        <col span={2} className="w-12" />
        <col />
        <col span={4} className="w-12" />
      </colgroup>
      <TableHeader className="bg-muted/50">
        <TableRow>
          <TableHead scope="col">이름</TableHead>
          <TableHead scope="col">기본 주소</TableHead>
          <TableHead scope="col" className="text-center">복사</TableHead>
          <TableHead scope="col" className="text-center">열기</TableHead>
          <TableHead scope="col">짧은 주소</TableHead>
          <TableHead scope="col" className="text-center">복사</TableHead>
          <TableHead scope="col" className="text-center">열기</TableHead>
          <TableHead scope="col" className="text-center">발급</TableHead>
          <TableHead scope="col" className="text-center">기능</TableHead>
        </TableRow>
      </TableHeader>
      {children}
    </Table>
  );
}

function AddressCells({ address, label }: { address?: CourseLinkAddress; label: string }) {
  const value = address?.disabled ? "" : address?.value ?? "";
  const onChange = address?.onChange;
  return (
    <>
      <TableCell>
        {address ? (
          <>
            <Input
              id={address.id}
              aria-label={label}
              aria-describedby={address.status ? `${address.id}-status` : undefined}
              className="read-only:bg-muted"
              type="url"
              inputMode="url"
              placeholder={address.placeholder ?? "https://"}
              maxLength={2_000}
              required={address.required}
              disabled={address.disabled}
              readOnly={!onChange}
              value={address.value}
              onChange={onChange && ((event) => onChange(event.target.value))}
            />
            {address.status && (
              <p id={`${address.id}-status`} className="mt-1 text-xs text-muted-foreground">{address.status}</p>
            )}
          </>
        ) : <span aria-hidden="true" className="text-muted-foreground">—</span>}
      </TableCell>
      <TableCell className="px-1 text-center">
        {address && <LinkActions action="copy" label={label} value={value} />}
      </TableCell>
      <TableCell className="px-1 text-center">
        {address && <LinkActions action="open" label={label} value={address.openDisabled ? "" : value} />}
      </TableCell>
    </>
  );
}

type CourseLinkTableRowProps = {
  label: string;
  parentLabel?: string;
  nameContent?: ReactNode;
  nameAction?: ReactNode;
  basic: CourseLinkAddress;
  short?: CourseLinkAddress;
  issue?: { onClick: () => void; disabled?: boolean; pending?: boolean };
  functions?: ReactNode;
};

export function CourseLinkTableRow({ label, parentLabel, nameContent, nameAction, basic, short, issue, functions }: CourseLinkTableRowProps) {
  const issueLabel = `${label} 짧은 주소 ${issue?.pending ? "발급 중" : "발급"}`;
  return (
    <TableRow data-link-row="">
      <th scope="row" className="px-2 py-2 text-left align-middle font-medium">
        <div className={nameAction ? "flex items-center gap-2 whitespace-nowrap" : "min-w-0"}>
          {nameContent ?? (
            <label htmlFor={basic.id} className={parentLabel ? "flex items-center gap-1.5 break-keep pl-3 font-normal" : "break-keep"}>
              {parentLabel && (
                <>
                  <CornerDownRight aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="sr-only">{parentLabel} 하위 항목 </span>
                </>
              )}
              {label}
              {(basic.required || short?.required) && <span aria-hidden="true" className="ml-1 text-destructive">*</span>}
            </label>
          )}
          {nameAction}
        </div>
      </th>
      <AddressCells label={`${label} 기본 주소`} address={basic} />
      <AddressCells label={`${label} 짧은 주소`} address={short} />
      <TableCell className="px-1 text-center">
        {issue && (
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={issueLabel}
            title={issueLabel}
            aria-busy={issue.pending}
            disabled={issue.disabled || issue.pending}
            onClick={issue.onClick}
          >
            {issue.pending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Link2 aria-hidden="true" />}
          </Button>
        )}
      </TableCell>
      <TableCell className="px-1 text-center">{functions}</TableCell>
    </TableRow>
  );
}
