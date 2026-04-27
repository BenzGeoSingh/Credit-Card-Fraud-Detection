
export enum RiskLevel {
  LOW = "Low",
  MEDIUM = "Medium",
  HIGH = "High",
  CRITICAL = "Critical"
}

export enum TransactionStatus {
  APPROVED = "Approved",
  PENDING = "Pending",
  FLAGGED = "Flagged",
  BLOCKED = "Blocked"
}

export interface Transaction {
  id: string;
  timestamp: string;
  amount: number;
  currency: string;
  merchant: string;
  category: string;
  location: {
    city: string;
    country: string;
    coordinates?: [number, number];
  };
  cardType: string;
  lastFour: string;
  riskScore: number; // 0 to 100
  riskLevel: RiskLevel;
  status: TransactionStatus;
  analysis?: string;
}

export interface DashboardStats {
  totalProcessed: number;
  fraudAlerts: number;
  avgRiskScore: number;
  volume24h: number;
}
