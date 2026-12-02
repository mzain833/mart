
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle2, ShieldCheck, XCircle, LoaderCircle } from "lucide-react";

import apiClient from "../../../lib/apiClient";
import "./VerifyEmailPage.css";

const VerifyEmailPage = () => {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState("verifying");
  const requestStarted = useRef(false);

  useEffect(() => {
    const verify = async () => {
      const token = searchParams.get("token")?.trim();

      if (!token) {
        setStatus("invalid");
        return;
      }

      if (requestStarted.current) return;
      requestStarted.current = true;

      try {
        const response = await apiClient.post("/auth/verify-email", {
          token,
        });

        toast.success(
          response.data.message || "Email verified successfully."
        );

        setStatus("success");
      } catch (error) {
        console.error(
          "Email verification failed:",
          error.response?.data || error
        );

        setStatus("invalid");
      }
    };

    verify();
  }, [searchParams]);

  return (
    <main className="verify-page">
      <div className="verify-background" />

      <section className="verify-card">
        <Link to="/" className="verify-brand">
          NEXA<span>MART</span>
        </Link>

        <div className={`verify-icon verify-icon--${status}`}>
          {status === "verifying" && <LoaderCircle size={34} />}
          {status === "success" && <CheckCircle2 size={34} />}
          {status === "invalid" && <XCircle size={34} />}
        </div>

        <span className="verify-eyebrow">
          <ShieldCheck size={15} />
          ACCOUNT SECURITY
        </span>

        {status === "verifying" && (
          <>
            <h1>Verifying your <span>email.</span></h1>
            <p>
              Please wait while we securely verify your NexaMart account.
            </p>
          </>
        )}

        {status === "success" && (
          <>
            <h1>Email <span>verified.</span></h1>
            <p>
              Your email address has been successfully verified.
              Your NexaMart account is now ready.
            </p>
            <Link to="/login" className="verify-button">
              Continue to Sign In
            </Link>
          </>
        )}

        {status === "invalid" && (
          <>
            <h1>Verification <span>unsuccessful.</span></h1>
            <p>
              This verification link is invalid, expired, or already used.
              Please request a new verification email.
            </p>
            <Link to="/login" className="verify-button">
              Return to Sign In
            </Link>
          </>
        )}

        <div className="verify-footer">
          SECURE SHOPPING. TRUSTED EXPERIENCE.
        </div>
      </section>
    </main>
  );
};

export default VerifyEmailPage;
