export interface Reference {
  id?: string;
  name: string;
  email: string;
  mobile: string;
  address: string;
  openingPoints?: number;
  points?: number;
  referenceNumber?: string;
  redeemedPoints?: number;
  status?: string;
  remarks?: string;
}

export interface PointLedgerEntry {
  id: string;
  referenceId: string;
  entryType: "OPENING" | "EARNED" | "MANUAL_ADD" | "MANUAL_SUBTRACT" | "REDEEM";
  points: number;
  amount: number;
  paymentMode?: string | null;
  bankName?: string | null;
  referenceNo?: string | null;
  notes?: string | null;
  transactionDate: string;
  createdBy?: string | null;
  createdAt?: string;
  recordSource: "TRANSACTION" | "REDEMPTION";
}

export interface RedemptionRecord {
  id: string;
  referenceId: string;
  referenceName?: string;
  referenceNumber?: string;
  referenceMobile?: string;
  points: number;
  amount: number;
  paymentMode: string;
  referenceNo?: string;
  notes?: string;
  redemptionDate: string;
  createdBy?: string;
  createdAt?: string;
}

export interface ReferenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Reference) => void;
  reference?: Reference;
  mode?: "add" | "edit" | "view";
  loading?: boolean;
}

export interface AdjustPointsModalProps {
  isOpen: boolean;
  onClose: () => void;
  reference: Reference | null;
  defaultType?: "ADD" | "SUBTRACT";
  onSuccess?: () => void;
}

export interface ReferenceTableProps {
  references: Reference[];
  onView: (ref: Reference) => void;
  onEdit: (ref: Reference) => void;
  onDelete: (ref: Reference) => void;
  onRedeem: (ref: Reference) => void;
  onAdjustPoints: (ref: Reference) => void;
  onHistory: (ref: Reference) => void;
  isLoading: boolean;
}

export interface RedeemModalProps {
  isOpen: boolean;
  onClose: () => void;
  reference: Reference | null;
  onSuccess?: () => void;
}

export interface RedemptionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  reference: Reference | null;
  onAdjustPoints?: () => void;
  disableClose?: boolean;
}
