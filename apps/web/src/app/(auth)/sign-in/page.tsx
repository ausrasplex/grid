import { redirect } from "next/navigation";
import { getAddressCompanyId, getSessionUserId } from "@/lib/session";
import { serverHasAccounts, signUpOpen } from "@/lib/auth";
import { signInLinksAvailable } from "@/lib/mail";
import { SignInForm } from "@/components/auth/SignInForm";
import { addressBusinessName } from "@/lib/addresses";

export const metadata = { title: "Sign in · Grid" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next: nextParam } = await searchParams;
  // Only same-site paths, so a crafted link can't bounce someone elsewhere.
  const next = nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";
  if (await getSessionUserId()) redirect(next);
  // On a business's own address: its name, and no new accounts (docs/business-email.md "Web addresses").
  const addressCompanyId = await getAddressCompanyId();
  const businessName = addressCompanyId ? await addressBusinessName(addressCompanyId) : null;
  const firstAccount = !addressCompanyId && !(await serverHasAccounts());
  return (
    <SignInForm
      firstAccount={firstAccount}
      canSignUp={!addressCompanyId && (await signUpOpen())}
      businessName={businessName}
      linksAvailable={await signInLinksAvailable()}
      next={next}
      linkError={
        !error
          ? null
          : error === "new_user_signup_disabled"
            ? "There's no account with that email yet. Ask the business you work with to invite you."
            : "That sign-in link has expired or was already used. Ask for a new one."
      }
    />
  );
}
