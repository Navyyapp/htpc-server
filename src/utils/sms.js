// Sends the OTP as a real SMS through Fast2SMS (DLT route). No Twilio.
// India requires a DLT-registered sender ID + approved template; Fast2SMS fills {#var#} with the values we pass.

export async function sendOtpSms(mobile, otp) {
  const { FAST2SMS_API_KEY, FAST2SMS_SENDER_ID, FAST2SMS_MESSAGE_ID } = process.env;
  if (!FAST2SMS_API_KEY || !FAST2SMS_SENDER_ID || !FAST2SMS_MESSAGE_ID) {
    throw new Error("SMS is not configured. Set FAST2SMS_API_KEY, FAST2SMS_SENDER_ID and FAST2SMS_MESSAGE_ID.");
  }

  // Template variables in order, separated by |. {otp} is replaced by the code.
  // Example: template "Your HPTC OTP is {#var#}" -> FAST2SMS_VARIABLES={otp}
  const variables = (process.env.FAST2SMS_VARIABLES || "{otp}").replaceAll("{otp}", otp);

  const res = await fetch("https://www.fast2sms.com/dev/bulkV2", {
    method: "POST",
    headers: { authorization: FAST2SMS_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      route: "dlt",
      sender_id: FAST2SMS_SENDER_ID,
      message: FAST2SMS_MESSAGE_ID,
      variables_values: variables,
      numbers: mobile
    }),
    signal: AbortSignal.timeout(15000)
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.return !== true) {
    throw new Error(`Fast2SMS error ${data.status_code || res.status}: ${Array.isArray(data.message) ? data.message.join(" ") : data.message || "send failed"}`);
  }
  return data;
}
