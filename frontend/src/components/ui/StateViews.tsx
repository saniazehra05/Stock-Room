"use client";

import React from "react";
import Link from "next/link";
import { Button, PageHeader, StateCard } from "./primitives";

export function NotAllowedView({ title = "Not allowed" }: { title?: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <StateCard
        variant="warning"
        title="You cannot do this"
        description="Your role or site does not allow it. Ask your store manager."
        actions={
          <Link href="/stock/find">
            <Button>Go to Find stock</Button>
          </Link>
        }
      />
    </div>
  );
}

export function NotFoundView() {
  return (
    <div>
      <PageHeader title="Not found" />
      <StateCard
        variant="not-found"
        title="Not found"
        description="We could not find that record."
        actions={
          <Link href="/stock/find">
            <Button>Go to Find stock</Button>
          </Link>
        }
      />
    </div>
  );
}

export function ConnectionLostView({
  pageTitle,
  onRetry,
}: {
  pageTitle: string;
  onRetry: () => void;
}) {
  return (
    <div>
      <PageHeader title={pageTitle} />
      <StateCard
        variant="danger"
        title="Connection lost"
        description="We could not confirm the save. Check the stock card before you try again."
        actions={
          <>
            <Button onClick={onRetry}>Try again</Button>
            <Link href="/stock/find">
              <Button variant="outline">Check stock card</Button>
            </Link>
          </>
        }
      />
    </div>
  );
}

export function ConcurrencyConflictView({
  pageTitle,
  onShowNewFigures,
}: {
  pageTitle: string;
  onShowNewFigures: () => void;
}) {
  return (
    <div>
      <PageHeader title={pageTitle} />
      <StateCard
        variant="warning"
        title="Stock changed while you worked"
        description="Someone else used this batch. Check the new figures. Your entry has not been saved."
        actions={<Button onClick={onShowNewFigures}>Show new figures</Button>}
      />
    </div>
  );
}
