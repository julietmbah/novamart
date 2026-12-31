"use client";

import { useState } from "react";
import { NIGERIAN_PHONE_PREFIX, nigerianNationalDigits } from "@/lib/checkout/shipping/delivery";

type Props = { id: string; value: string; onChange: (value: string) => void };

/** Keep the prefix separate from editable digits; retain the full number in delivery data. */
export default function DeliveryPhoneField({ id, value, onChange }: Props) {
  const [invalid, setInvalid] = useState(false);
  const national = nigerianNationalDigits(value) ?? "";
  return (
    <label className="nmco-field" htmlFor={id}>
      <span>Phone number <b aria-hidden="true">*</b></span>
      <span className="nmco-phone">
        <span className="nmco-phone-prefix" aria-hidden="true">{NIGERIAN_PHONE_PREFIX}</span>
        <input
          id={id}
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={national}
          placeholder="8012345678"
          pattern="[1-9][0-9]{9}"
          required
          aria-describedby={`${id}-hint`}
          aria-invalid={invalid && !national ? true : undefined}
          onChange={(event) => {
            const digits = nigerianNationalDigits(event.target.value);
            if (digits === null) {
              // Don't truncate or silently submit an old number after an invalid paste.
              setInvalid(true);
              onChange("");
              return;
            }
            setInvalid(false);
            onChange(digits ? NIGERIAN_PHONE_PREFIX + digits : "");
          }}
        />
      </span>
      <small id={`${id}-hint`} className="nmco-phone-hint">
        {invalid && !national ? "Enter a valid Nigerian number. +234 is already included." : "Enter 10 digits after +234, without the leading 0."}
      </small>
    </label>
  );
}
