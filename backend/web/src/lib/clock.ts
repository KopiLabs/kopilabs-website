// "15:00" or "15:00:00" to "03:00pm", "09:15" to "09:15am".
export const clock = (t: string) => {
  const [h, m] = t.split(":");
  return `${String(Number(h) % 12 || 12).padStart(2, "0")}:${m}${Number(h) < 12 ? "am" : "pm"}`;
};
