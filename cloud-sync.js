(() => {
  const config = window.LOVE_SUPABASE_CONFIG || {};
  const isConfigured =
    typeof config.url === "string" &&
    config.url.startsWith("https://") &&
    typeof config.anonKey === "string" &&
    config.anonKey.length > 20 &&
    !config.anonKey.includes("YOUR_SUPABASE");

  function getClient() {
    if (!isConfigured) {
      throw new Error("Cloud sync is not configured. Add your Supabase URL and anon key in supabase-config.js.");
    }
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error("Supabase could not load. Check your internet connection and reload the page.");
    }
    if (!client) client = window.supabase.createClient(config.url, config.anonKey);
    return client;
  }

  let client;

  async function resultOf(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  }

  async function listEntries(kind) {
    return resultOf(
      getClient()
        .from("love_entries")
        .select("*")
        .eq("kind", kind)
        .order("created_at", { ascending: true })
    );
  }

  async function initializeEntries(kind, localEntries, starterEntries) {
    const existing = await listEntries(kind);
    const entriesToImport = [];
    if (existing.length === 0) {
      const source = Array.isArray(localEntries) ? localEntries : starterEntries;
      source.forEach((entry, index) => {
        entriesToImport.push({
          id: "starter-" + kind + "-" + (index + 1),
          kind,
          title: entry.title || "",
          date: entry.date || "",
          author: entry.author || "",
          content: entry.text || ""
        });
      });
    } else {
      const migrationKey = "love-cloud-migrated-" + kind;
      let alreadyMigrated = false;
      try {
        alreadyMigrated = localStorage.getItem(migrationKey) === "true";
      } catch (error) {
        console.error("Could not check the local migration status.", error);
      }

      if (!alreadyMigrated && Array.isArray(localEntries) && localEntries.length) {
        const remoteContent = new Set(existing.map((entry) =>
          JSON.stringify([entry.title || "", entry.date || "", entry.author || "", entry.content || ""])
        ));
        localEntries.forEach((entry, index) => {
          const signature = JSON.stringify([entry.title || "", entry.date || "", entry.author || "", entry.text || ""]);
          if (!remoteContent.has(signature)) {
            entriesToImport.push({
              id: "legacy-" + kind + "-" + index + "-" + crypto.randomUUID(),
              kind,
              title: entry.title || "",
              date: entry.date || "",
              author: entry.author || "",
              content: entry.text || ""
            });
          }
        });
      }
    }

    if (entriesToImport.length) {
      await resultOf(getClient().from("love_entries").upsert(entriesToImport));
    }

    try {
      localStorage.setItem("love-cloud-migrated-" + kind, "true");
    } catch (error) {
      console.error("Could not save the local migration status.", error);
    }

    return listEntries(kind);
  }

  async function addEntry(kind, entry) {
    return resultOf(getClient().from("love_entries").insert({
      id: crypto.randomUUID(),
      kind,
      title: entry.title || "",
      date: entry.date || "",
      author: entry.author || "",
      content: entry.text || ""
    }).select("*").single());
  }

  async function updateEntry(id, entry) {
    return resultOf(getClient().from("love_entries").update({
      title: entry.title || "",
      date: entry.date || "",
      author: entry.author || "",
      content: entry.text || ""
    }).eq("id", id).select("*").single());
  }

  async function deleteEntry(id) {
    await resultOf(getClient().from("love_entries").delete().eq("id", id));
  }

  function subscribeToTable(table, callback, statusCallback) {
    const channel = getClient()
      .channel(table + "-" + crypto.randomUUID())
      .on("postgres_changes", { event: "*", schema: "public", table }, callback)
      .subscribe((status, error) => {
        if (statusCallback) statusCallback(status, error);
      });
    return () => getClient().removeChannel(channel);
  }

  async function listGallery() {
    return resultOf(getClient().from("love_gallery").select("*").order("sort_order", { ascending: true }).order("created_at", { ascending: true }));
  }

  async function uploadMedia(file, mediaType) {
    const client = getClient();
    const extension = file.name.includes(".") ? file.name.split(".").pop().replace(/[^a-zA-Z0-9]/g, "").toLowerCase() : "";
    const path = "uploads/" + crypto.randomUUID() + (extension ? "." + extension : "");
    const { error: uploadError } = await client.storage.from("love-media").upload(path, file, {
      cacheControl: "3600",
      contentType: file.type,
      upsert: false
    });
    if (uploadError) throw uploadError;

    const { data, error } = await client.from("love_gallery").insert({
      id: crypto.randomUUID(),
      media_type: mediaType,
      object_path: path,
      source_url: null,
      name: file.name,
      alt: file.name,
      is_default: false
    }).select("*").single();
    if (error) {
      const { error: cleanupError } = await client.storage.from("love-media").remove([path]);
      if (cleanupError) console.error("Could not clean up the uploaded file after the gallery record failed.", cleanupError);
      throw error;
    }
    return data;
  }

  async function deleteGalleryItem(item) {
    const client = getClient();
    await resultOf(client.from("love_gallery").delete().eq("id", item.id));
    if (item.object_path) {
      const { error } = await client.storage.from("love-media").remove([item.object_path]);
      if (error) throw error;
    }
  }

  function mediaUrl(item) {
    if (item.object_path) {
      return getClient().storage.from("love-media").getPublicUrl(item.object_path).data.publicUrl;
    }
    return item.source_url;
  }

  window.loveCloud = {
    isConfigured,
    initializeEntries,
    listEntries,
    addEntry,
    updateEntry,
    deleteEntry,
    subscribeEntries: (callback, statusCallback) => subscribeToTable("love_entries", callback, statusCallback),
    listGallery,
    uploadMedia,
    deleteGalleryItem,
    mediaUrl,
    subscribeGallery: (callback, statusCallback) => subscribeToTable("love_gallery", callback, statusCallback)
  };
})();
