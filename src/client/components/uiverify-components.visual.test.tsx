import { takeSnapshot } from "@uiverify/vitest";
import { CirclePlus, Inbox } from "lucide-react";
import { test } from "vitest";
import { render } from "vitest-browser-react";
import { EmptyState } from "@/client/components/EmptyState";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/client/components/ui/card";

test("button and badge states", async () => {
  await render(
    <main className="flex w-[720px] flex-col gap-6 rounded-xl bg-card p-8 shadow-sm">
      <div>
        <h1 className="text-xl font-semibold">CRM actions</h1>
        <p className="text-sm text-muted-foreground">
          Core controls and their stable states.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button>
          <CirclePlus />
          Add contact
        </Button>
        <Button variant="outline">Import CSV</Button>
        <Button variant="secondary">Save view</Button>
        <Button pending>Saving</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge>Active</Badge>
        <Badge variant="success">Won</Badge>
        <Badge variant="warning">Follow up</Badge>
        <Badge variant="destructive">Overdue</Badge>
      </div>
    </main>,
  );
  await takeSnapshot("controls");
});

test("empty contacts view", async () => {
  await render(
    <main className="w-[720px] rounded-xl bg-card p-6 shadow-sm">
      <EmptyState
        icon={Inbox}
        title="No contacts yet"
        description="Add the first contact or import a CSV to begin building this workspace."
        media="rows"
        action={
          <Button>
            <CirclePlus />
            Add contact
          </Button>
        }
      />
    </main>,
  );
  await takeSnapshot("empty contacts");
});

test("deal summary card", async () => {
  await render(
    <Card className="w-[520px]">
      <CardHeader>
        <CardTitle>Northstar renewal</CardTitle>
        <CardDescription>Acme Corp · closes December 31</CardDescription>
      </CardHeader>
      <CardContent className="flex items-center justify-between">
        <span className="text-2xl font-semibold">$48,000</span>
        <Badge variant="info">Proposal</Badge>
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button variant="ghost" size="sm">
          Open company
        </Button>
        <Button size="sm">Update deal</Button>
      </CardFooter>
    </Card>,
  );
  await takeSnapshot("deal summary");
});
