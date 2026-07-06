export interface PerpsConfig {
  apiUrl?: string;
  rpcUrl?: string;
  walletName?: string;
  traderSubaccountIndex?: number;
  [key: string]: unknown;
}

export interface ToolResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export declare class ClaWDPerps {
  readonly config: PerpsConfig;
  constructor(config?: PerpsConfig);
  listMarkets(): Promise<ToolResult>;
  getTicker(symbol: string): Promise<ToolResult>;
  getAllTickers(): Promise<ToolResult>;
  getOrderbook(symbol: string, depth?: number): Promise<ToolResult>;
  getPortfolio(authority?: string): Promise<ToolResult>;
  listPositions(authority?: string): Promise<ToolResult>;
  health(): Promise<ToolResult>;
}
