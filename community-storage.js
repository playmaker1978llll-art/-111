(() => {
  let databasePromise;

  function openStorage() {
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open("starsea-community", 2);
        request.onupgradeneeded = event => {
          const database = request.result;
          if (event.oldVersion < 1) {
            database.createObjectStore("settings");
            const history = database.createObjectStore("entries", { keyPath: "id", autoIncrement: true });
            history.createIndex("section", "section");
          }
          if (event.oldVersion < 2) {
            database.createObjectStore("organizations", { keyPath: "id", autoIncrement: true });
          }
        };
        request.onsuccess = () => {
          const database = request.result;
          database.onversionchange = () => {
            database.close();
            databasePromise = undefined;
          };
          resolve(database);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("Storage is blocked"));
      });
      databasePromise.catch(() => { databasePromise = undefined; });
    }
    return databasePromise;
  }

  async function run(name, mode, operation) {
    const database = await openStorage();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(name, mode);
      const request = operation(transaction.objectStore(name));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  window.communityStorage = { run };
})();
