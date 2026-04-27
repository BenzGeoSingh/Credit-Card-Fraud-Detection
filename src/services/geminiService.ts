import { GoogleGenAI } from "@google/genai";
import { Transaction } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function analyzeTransaction(transaction: Transaction): Promise<string> {
  const prompt = `
    Analyze the following credit card transaction for potential fraud.
    
    Transaction Details:
    - Merchant: ${transaction.merchant}
    - Category: ${transaction.category}
    - Amount: ${transaction.amount} ${transaction.currency}
    - Location: ${transaction.location.city}, ${transaction.location.country}
    - Risk Score: ${transaction.riskScore}
    
    Provide a professional forensic summary (max 100 words) explaining why this transaction might be considered risky or safe. Focus on patterns typical of credit card fraud if applicable (e.g., unusual amounts, geographical distance, high-risk merchants).
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text || "No analysis available.";
  } catch (error) {
    console.error("Gemini Analysis Error:", error);
    return "AI analysis unavailable at this moment.";
  }
}

export async function getRiskInsights(transactions: Transaction[]): Promise<string> {
  const summary = transactions.map(t => `- ${t.merchant}: ${t.amount} ${t.currency} (${t.riskLevel})`).join("\n");
  
  const prompt = `
    Based on the following recent transactions, summarize the current fraud risk profile for this account.
    
    Recent Transactions:
    ${summary}
    
    Provide 3 concise strategic recommendations for mitigating potential risks.
  `;

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
    });
    return response.text || "No insights available.";
  } catch (error) {
    console.error("Gemini Insights Error:", error);
    return "AI insights unavailable.";
  }
}
