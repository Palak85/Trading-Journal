const DB_NAME = 'TradingJournalDB';
const DB_VERSION = 1;

class TradingDB {
  constructor() {
    this.db = null;
  }

  /**
   * Initializes the database connection and creates stores if they don't exist.
   */
  init() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e) => {
        const db = e.target.result;

        // Trades Store
        if (!db.objectStoreNames.contains('trades')) {
          db.createObjectStore('trades', { keyPath: 'id' });
        }

        // Settings Store
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' });
        }

        // Reviews Store (Weekly / Monthly summaries)
        if (!db.objectStoreNames.contains('reviews')) {
          db.createObjectStore('reviews', { keyPath: 'id' });
        }
      };

      request.onsuccess = (e) => {
        this.db = e.target.result;
        resolve(this);
      };

      request.onerror = (e) => {
        console.error("IndexedDB initialization failed:", e.target.error);
        reject(e.target.error);
      };
    });
  }

  /**
   * Saves or updates a trade card.
   */
  saveTrade(trade) {
    return this._transaction('trades', 'readwrite', (store) => store.put(trade));
  }

  /**
   * Fetches a single trade by ID.
   */
  getTrade(id) {
    return this._transaction('trades', 'readonly', (store) => store.get(id));
  }

  /**
   * Fetches all logged trades.
   */
  getAllTrades() {
    return this._transaction('trades', 'readonly', (store) => store.getAll())
      .then(trades => {
        // Sort trades by timestamp descending
        return trades.sort((a, b) => b.timestamp - a.timestamp);
      });
  }

  /**
   * Deletes a trade by ID.
   */
  deleteTrade(id) {
    return this._transaction('trades', 'readwrite', (store) => store.delete(id));
  }

  /**
   * Fetches key settings values.
   */
  getSetting(key, defaultValue) {
    return this._transaction('settings', 'readonly', (store) => store.get(key))
      .then(result => result ? result.value : defaultValue);
  }

  /**
   * Saves a setting key-value pair.
   */
  saveSetting(key, value) {
    return this._transaction('settings', 'readwrite', (store) => store.put({ key, value }));
  }

  /**
   * Fetches a weekly or monthly review.
   */
  getReview(id) {
    return this._transaction('reviews', 'readonly', (store) => store.get(id));
  }

  /**
   * Saves a weekly or monthly review.
   */
  saveReview(review) {
    return this._transaction('reviews', 'readwrite', (store) => store.put(review));
  }

  /**
   * Fetches all weekly and monthly review objects.
   */
  getAllReviews() {
    return this._transaction('reviews', 'readonly', (store) => store.getAll());
  }

  /**
   * Prepares a JSON backup structure containing all data stores.
   */
  exportData() {
    return Promise.all([
      this.getAllTrades(),
      this._transaction('settings', 'readonly', (store) => store.getAll()),
      this.getAllReviews()
    ]).then(([trades, settings, reviews]) => {
      return {
        trades,
        settings,
        reviews,
        exportedAt: new Date().toISOString(),
        version: DB_VERSION
      };
    });
  }

  /**
   * Overwrites the local database with a restored JSON backup structure.
   */
  importData(data) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("Database not initialized"));
        return;
      }
      
      const tx = this.db.transaction(['trades', 'settings', 'reviews'], 'readwrite');
      
      tx.onerror = (e) => reject(e.target.error);
      tx.oncomplete = () => resolve();

      // Clear existing records
      tx.objectStore('trades').clear();
      tx.objectStore('settings').clear();
      tx.objectStore('reviews').clear();

      // Populate trades
      if (data.trades && Array.isArray(data.trades)) {
        data.trades.forEach(t => tx.objectStore('trades').put(t));
      }
      // Populate settings
      if (data.settings && Array.isArray(data.settings)) {
        data.settings.forEach(s => tx.objectStore('settings').put(s));
      }
      // Populate reviews
      if (data.reviews && Array.isArray(data.reviews)) {
        data.reviews.forEach(r => tx.objectStore('reviews').put(r));
      }
    });
  }

  /**
   * Completely clears all stores (trades, settings, reviews) in the database.
   */
  clearAllData() {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("Database not initialized"));
        return;
      }
      
      const tx = this.db.transaction(['trades', 'settings', 'reviews'], 'readwrite');
      
      tx.onerror = (e) => reject(e.target.error);
      tx.oncomplete = () => resolve();

      tx.objectStore('trades').clear();
      tx.objectStore('settings').clear();
      tx.objectStore('reviews').clear();
    });
  }

  /**
   * Internal helper function to wrap object store transactions in Promises.
   */
  _transaction(storeName, mode, callback) {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        reject(new Error("Database connection is closed."));
        return;
      }
      try {
        const tx = this.db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const request = callback(store);

        tx.oncomplete = () => {
          resolve(request.result);
        };

        tx.onerror = (e) => {
          reject(e.target.error);
        };
      } catch (err) {
        reject(err);
      }
    });
  }
}

// Attach database helper globally
window.tradingDB = new TradingDB();
