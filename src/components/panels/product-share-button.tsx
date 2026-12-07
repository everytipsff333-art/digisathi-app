"use client";

import { useRef, useState } from "react";
import { createProductReferralLink } from "@/app/referral-actions";

export function ProductShareButton({
  productId,
  productName,
}: {
  productId: string;
  productName: string;
}) {
  const [url, setUrl] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, setIsPending] = useState(false);
  const linkInput = useRef<HTMLInputElement>(null);

  async function copyLink() {
    if (!url) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
      await navigator.clipboard.writeText(url);
      setMessage("Referral link copied.");
    } catch {
      linkInput.current?.focus();
      linkInput.current?.select();
      setMessage("Copy is unavailable here. The link is selected so you can copy it manually.");
    }
  }

  async function shareProduct() {
    setIsPending(true);
    setMessage("");
    try {
      const result = await createProductReferralLink(productId);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setUrl(result.url);
      if (navigator.share) {
        try {
          await navigator.share({
            title: `DigiSathi referral: ${productName}`,
            text: `View this ${productName} referral`,
            url: result.url,
          });
          setMessage("Share sheet opened. This link can be used once and expires in 7 days.");
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            setMessage("Sharing cancelled. The single-use link is ready below.");
          } else {
            setMessage("The link is ready below. Copy it to share.");
          }
        }
      } else {
        try {
          if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable.");
          await navigator.clipboard.writeText(result.url);
          setMessage("Referral link copied. It can be used once and expires in 7 days.");
        } catch {
          setMessage("The link is ready below. Copy it to share.");
        }
      }
    } catch {
      setMessage("Unable to create a referral link right now. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="product-share-control">
      <button
        className="small-button"
        disabled={isPending}
        onClick={shareProduct}
        type="button"
      >
        {isPending ? "Creating link..." : "Share referral link"}
      </button>
      {url ? (
        <div className="product-share-link">
          <label className="field-label">
            Single-use referral link
            <input
              aria-label="Single-use referral link"
              className="form-control"
              readOnly
              ref={linkInput}
              value={url}
            />
          </label>
          <button className="small-button" onClick={copyLink} type="button">
            Copy link
          </button>
        </div>
      ) : null}
      <span aria-live="polite" className="helper-text" role="status">{message}</span>
    </div>
  );
}
