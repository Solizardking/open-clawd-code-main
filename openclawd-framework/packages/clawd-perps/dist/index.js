function unavailable(operation) {
  return {
    success: false,
    error:
      `Rise SDK operation "${operation}" is unavailable in this local compatibility package. ` +
      "Install the full openclawd-framework package or use the Vulcan fallback.",
  };
}

export class ClaWDPerps {
  constructor(config = {}) {
    this.config = config;
  }

  async listMarkets() {
    return unavailable("listMarkets");
  }

  async getTicker() {
    return unavailable("getTicker");
  }

  async getAllTickers() {
    return unavailable("getAllTickers");
  }

  async getOrderbook() {
    return unavailable("getOrderbook");
  }

  async getPortfolio() {
    return unavailable("getPortfolio");
  }

  async listPositions() {
    return unavailable("listPositions");
  }

  async health() {
    return unavailable("health");
  }
}
