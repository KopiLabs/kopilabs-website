// The parent chats sample is for trying out on our own computers. It never shows on the live site.
export const sampleChats = process.env.NODE_ENV !== "production" || process.env.SAMPLE_CHATS === "1";
