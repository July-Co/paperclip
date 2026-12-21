import { useEffect } from "react";
import { KeyRound } from "lucide-react";
import { useBreadcrumbs } from "../../context/BreadcrumbContext";
import { companyNoun, withIndefiniteArticle } from "../../lib/product-branding";
import { MyUserSecretsTab } from "./MyUserSecretsTab";

/**
 * The Secrets page for a member whom PAPERCLIP_MEMBER_SCOPE=strict refuses
 * the company's secrets (July fork, ui/src/lib/member-scope.ts): only their
 * own values ("My secrets"), with no company-secrets, vaults or proposals
 * tabs and no admin controls, so nothing on it ends in "Company admin access
 * required". Renders nothing until the access snapshot is known.
 */
export function MySecretsPage({ companyId, ready }: { companyId: string | null; ready: boolean }) {
  const { setBreadcrumbs } = useBreadcrumbs();
  useEffect(() => {
    setBreadcrumbs([{ label: "My secrets" }]);
  }, [setBreadcrumbs]);

  if (!companyId) {
    return <div className="p-6 text-sm text-muted-foreground">Select {withIndefiniteArticle(companyNoun("organization"))} to see your secrets.</div>;
  }
  if (!ready) return null;

  return (
    <div className="flex max-w-6xl flex-col gap-4" data-testid="my-secrets-page">
      <div className="flex items-center gap-2">
        <KeyRound className="h-5 w-5 text-muted-foreground" />
        <h1 className="text-lg font-semibold">My secrets</h1>
      </div>
      <MyUserSecretsTab companyId={companyId} />
    </div>
  );
}
