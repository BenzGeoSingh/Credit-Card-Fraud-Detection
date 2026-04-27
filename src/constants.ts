import { Transaction, RiskLevel, TransactionStatus } from "./types";

export const MERCHANTS = [
  { name: "Amazon", category: "E-commerce" },
  { name: "Starbucks", category: "Food & Beverage" },
  { name: "Apple Store", category: "Electronics" },
  { name: "Walmart", category: "Retail" },
  { name: "Terminal 4 Airport", category: "Travel" },
  { name: "Steam Games", category: "Entertainment" },
  { name: "Shell Gas Station", category: "Automotive" },
  { name: "Luxury Boutique", category: "Shopping" },
  { name: "Crypto Exchange X", category: "Finance" },
  { name: "Unknown Merchant", category: "Uncategorized" },
];

export const LOCATIONS = [
  { city: "New York", country: "USA" },
  { city: "London", country: "UK" },
  { city: "Tokyo", country: "Japan" },
  { city: "Lagos", country: "Nigeria" },
  { city: "Moscow", country: "Russia" },
  { city: "Berlin", country: "Germany" },
  { city: "Unknown", country: "Unknown" },
];

export const INITIAL_TRANSACTIONS: Transaction[] = [
  {
    id: "tx_1",
    timestamp: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    amount: 1250.0,
    currency: "USD",
    merchant: "Luxury Boutique",
    category: "Shopping",
    location: { city: "Paris", country: "France" },
    cardType: "Visa",
    lastFour: "4242",
    riskScore: 85,
    riskLevel: RiskLevel.HIGH,
    status: TransactionStatus.FLAGGED,
  },
  {
    id: "tx_2",
    timestamp: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
    amount: 4.5,
    currency: "USD",
    merchant: "Starbucks",
    category: "Food & Beverage",
    location: { city: "Seattle", country: "USA" },
    cardType: "Mastercard",
    lastFour: "8821",
    riskScore: 12,
    riskLevel: RiskLevel.LOW,
    status: TransactionStatus.APPROVED,
  },
  {
    id: "tx_3",
    timestamp: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    amount: 899.99,
    currency: "USD",
    merchant: "Electronics Hub",
    category: "Electronics",
    location: { city: "Seoul", country: "South Korea" },
    cardType: "Amex",
    lastFour: "1002",
    riskScore: 45,
    riskLevel: RiskLevel.MEDIUM,
    status: TransactionStatus.PENDING,
  }
];
