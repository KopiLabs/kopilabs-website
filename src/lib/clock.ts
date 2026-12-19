// "21:00" or "21:00:00" to "9:00 pm", "09:15" to "9:15 am".
export const clock = (t: string) => {
  const [h, m] = t.split(":");
  return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? "am" : "pm"}`;
};
