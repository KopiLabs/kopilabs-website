// The parent chats sample (made-up parents, nothing saved or sent) is for trying out. It shows on our own computers, with SAMPLE_CHATS=1,
// and in the businesses listed here, which are our own test businesses. Never add a real customer's business.
const SAMPLE_BUSINESSES = ["rifrif-teach"];
const everywhere = process.env.NODE_ENV !== "production" || process.env.SAMPLE_CHATS === "1";
export const sampleChatsFor = (slug: string | null) => everywhere || (!!slug && SAMPLE_BUSINESSES.includes(slug));
