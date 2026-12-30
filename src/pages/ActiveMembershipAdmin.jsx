
import * as XLSX from "xlsx";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import "@fortawesome/fontawesome-free/css/all.min.css";
import supabase from "../supabaseClient.js";
import "../styles/PublicMembership.css";
import "../styles/ActiveMembershipAdmin.css";

const PAGE_SIZE = 10;

const emptyMember = () => ({
  full_name: "",
  total_contributed: "0"
});

export default function ActiveMembershipAdmin() {
  const [members, setMembers] = useState([]);
  const [original, setOriginal] = useState({});
  const [selected, setSelected] = useState([]);

  const [totalMembers, setTotalMembers] = useState(0);
  const [totalContributions, setTotalContributions] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);

  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState("name");

  const [newMembers, setNewMembers] = useState([emptyMember()]);

  const [authorized, setAuthorized] = useState(false);
  const [sessionChecked, setSessionChecked] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");


  
const [excelColumns, setExcelColumns] = useState([]);
const [excelRows, setExcelRows] = useState([]);
const [excelFileName, setExcelFileName] = useState("");

const [nameColumn, setNameColumn] = useState("0");
const [contributionColumn, setContributionColumn] = useState("");

const [importingExcel, setImportingExcel] = useState(false);
const [importProgress, setImportProgress] = useState(0);
const [importMessage, setImportMessage] = useState("");



  const sentinelRef = useRef(null);
  const offsetRef = useRef(0);
  const busyRef = useRef(false);
  const requestRef = useRef(0);
  const hasMoreRef = useRef(true);
  const searchRef = useRef("");
  const sortRef = useRef("name");

  const formatMoney = amount =>
    `KSh ${Number(amount || 0).toLocaleString("en-KE")}`;

  // ADMIN AUTHENTICATION
   useEffect(() => {
    let mounted = true;

    const checkAdmin = async session => {
      if (!session?.user) {
        if (mounted) {
          setAuthorized(false);
          setSessionChecked(true);
        }
        return;
      }

      const { data, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("user_id", session.user.id)
        .single();

      if (!mounted) return;

      if (error) {
        console.error(error);
        setAuthorized(false);
      } else {
        setAuthorized(
          ["admin", "welfare-admin"].includes(data?.role)
        );
      }

      setSessionChecked(true);
    };

    supabase.auth.getSession().then(({ data }) => {
      checkAdmin(data.session);
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      checkAdmin(session);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // STATISTICS
  const fetchStatistics = useCallback(async () => {
    const { data, error } = await supabase.rpc(
      "get_membership_statistics"
    );

    if (error) {
      console.error("Statistics:", error);
      return;
    }

    if (data?.length) {
      setTotalMembers(Number(data[0].total_members || 0));
      setTotalContributions(
        Number(data[0].total_contributions || 0)
      );
    }
  }, []);

  // FETCH MEMBERS
  const loadMembers = useCallback(async (reset = false) => {
    if (!authorized || busyRef.current) return;
    if (!reset && !hasMoreRef.current) return;

    busyRef.current = true;

    if (reset) {
      setLoading(true);
      setError("");
      setSelected([]);
      offsetRef.current = 0;
      hasMoreRef.current = true;
      setHasMore(true);
    } else {
      setLoadingMore(true);
    }

    const requestId = ++requestRef.current;
    const from = reset ? 0 : offsetRef.current;

    try {
      let query = supabase
        .from("active_members")
        .select("id, full_name, total_contributed", {
          count: "exact"
        });

      if (sortRef.current === "highest") {
        query = query
          .order("total_contributed", {
            ascending: false,
            nullsFirst: false
          })
          .order("full_name", { ascending: true });
      } else if (sortRef.current === "lowest") {
        query = query
          .order("total_contributed", {
            ascending: true,
            nullsFirst: false
          })
          .order("full_name", { ascending: true });
      } else {
        query = query.order("full_name", { ascending: true });
      }

      if (searchRef.current.trim()) {
        query = query.ilike(
          "full_name",
          `%${searchRef.current.trim()}%`
        );
      }

      query = query.range(from, from + PAGE_SIZE - 1);

      const { data, error, count } = await query;

      if (requestId !== requestRef.current) return;
      if (error) throw error;

      const rows = data || [];

      setMembers(previous =>
        reset ? rows : [...previous, ...rows]
      );

      setOriginal(previous => {
        const updated = reset ? {} : { ...previous };

        rows.forEach(member => {
          updated[member.id] = {
            full_name: member.full_name || "",
            total_contributed: Number(
              member.total_contributed || 0
            )
          };
        });

        return updated;
      });

      setFilteredCount(count || 0);
      offsetRef.current = from + rows.length;

      const more = rows.length === PAGE_SIZE;
      hasMoreRef.current = more;
      setHasMore(more);

    } catch (err) {
      console.error("Loading members:", err);
      setError("Unable to load members. Please try again.");
    } finally {
      if (requestId === requestRef.current) {
        busyRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [authorized]);

  // SEARCH AND SORT
  useEffect(() => {
    if (!authorized) return;

    searchRef.current = search;
    sortRef.current = sortOrder;

    loadMembers(true);
    fetchStatistics();

    return () => {
      requestRef.current++;
      busyRef.current = false;
    };
  }, [authorized, search, sortOrder, loadMembers, fetchStatistics]);

  // INFINITE SCROLL
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !authorized) return;

    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) {
        loadMembers(false);
      }
    }, {
      rootMargin: "250px",
      threshold: 0
    });

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [authorized, loadMembers]);

  // TRACK EDITED RECORDS
  const dirtyMembers = useMemo(() => {
    return members.filter(member => {
      const old = original[member.id];
      if (!old) return false;

      return (
        member.full_name !== old.full_name ||
        String(member.total_contributed) !==
          String(old.total_contributed)
      );
    });
  }, [members, original]);

  // EDIT INPUT
  const updateMember = (id, field, value) => {
    setMembers(previous =>
      previous.map(member =>
        member.id === id
          ? { ...member, [field]: value }
          : member
      )
    );
  };

  // SAVE ALL EDITS
  const saveChanges = async () => {
    if (!dirtyMembers.length || saving) return;

    const invalid = dirtyMembers.some(member =>
      !member.full_name?.trim() ||
      member.total_contributed === "" ||
      !Number.isFinite(Number(member.total_contributed)) ||
      Number(member.total_contributed) < 0
    );

    if (invalid) {
      setError("Check member names and contribution amounts.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      const results = await Promise.all(
        dirtyMembers.map(member =>
          supabase
            .from("active_members")
            .update({
              full_name: member.full_name.trim(),
              total_contributed: Number(member.total_contributed)
            })
            .eq("id", member.id)
        )
      );

      const failed = results.find(result => result.error);
      if (failed) throw failed.error;

      setMembers(previous =>
        previous.map(member => ({
          ...member,
          full_name: member.full_name.trim(),
          total_contributed: Number(member.total_contributed)
        }))
      );

      setOriginal(previous => {
        const updated = { ...previous };

        dirtyMembers.forEach(member => {
          updated[member.id] = {
            full_name: member.full_name.trim(),
            total_contributed: Number(member.total_contributed)
          };
        });

        return updated;
      });

      setNotice(`${dirtyMembers.length} members updated successfully.`);
      await fetchStatistics();

    } catch (err) {
      console.error(err);
      setError(err.message || "Unable to save changes.");
    } finally {
      setSaving(false);
    }
  };

  // SELECT MEMBERS
  const toggleMember = id => {
    setSelected(previous =>
      previous.includes(id)
        ? previous.filter(item => item !== id)
        : [...previous, id]
    );
  };

  const allSelected =
    members.length > 0 &&
    members.every(member => selected.includes(member.id));

  const toggleAll = checked => {
    setSelected(checked ? members.map(m => m.id) : []);
  };

  // DELETE SELECTED
  const deleteSelected = async () => {
    if (!selected.length || deleting) return;

    if (!window.confirm(
      `Are you sure you want to delete ${selected.length} members?`
    )) return;

    setDeleting(true);
    setError("");
    setNotice("");

    try {
      const { error } = await supabase
        .from("active_members")
        .delete()
        .in("id", selected);

      if (error) throw error;

      const deleted = [...selected];

      setMembers(previous =>
        previous.filter(member => !deleted.includes(member.id))
      );

      setOriginal(previous => {
        const updated = { ...previous };
        deleted.forEach(id => delete updated[id]);
        return updated;
      });

      setFilteredCount(previous =>
        Math.max(0, previous - deleted.length)
      );

      setSelected([]);
      setNotice(`${deleted.length} members deleted successfully.`);

      await fetchStatistics();

    } catch (err) {
      console.error(err);
      setError(err.message || "Unable to delete members.");
    } finally {
      setDeleting(false);
    }
  };

  // ADD / REMOVE INPUT ROWS
  const updateNewMember = (index, field, value) => {
    setNewMembers(previous =>
      previous.map((member, i) =>
        i === index ? { ...member, [field]: value } : member
      )
    );
  };

  const addAnotherRow = () => {
    setNewMembers(previous => [...previous, emptyMember()]);
  };

  const removeNewRow = index => {
    setNewMembers(previous =>
      previous.filter((_, i) => i !== index)
    );
  };

  // SAVE MULTIPLE NEW MEMBERS
  const addMembers = async e => {
    e.preventDefault();
    if (adding) return;

    const records = newMembers.map(member => ({
      full_name: member.full_name.trim(),
      total_contributed: Number(member.total_contributed)
    }));

    if (records.some(member =>
      !member.full_name ||
      member.total_contributed < 0 ||
      !Number.isFinite(member.total_contributed)
    )) {
      setError("Enter valid names and contribution amounts for every row.");
      return;
    }

    setAdding(true);
    setError("");
    setNotice("");

    try {
      const { error } = await supabase
        .from("active_members")
        .insert(records);

      if (error) throw error;

      setNewMembers([emptyMember()]);
      setNotice(`${records.length} members added successfully.`);

      requestRef.current++;
      busyRef.current = false;

      await loadMembers(true);
      await fetchStatistics();

    } catch (err) {
      console.error(err);
      setError(err.message || "Unable to add members.");
    } finally {
      setAdding(false);
    }
  };

  // ACCESS CONTROL
  if (!sessionChecked) {
    return (
      <main className="membershipPage">
        <div className="adminMessage">
          <i className="fa-solid fa-spinner fa-spin"></i>
          Checking administrator access...
        </div>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="membershipPage">
        <div className="adminMessage">
          <i className="fa-solid fa-lock"></i>
          <h2>Access Denied</h2>
          <p>You are not authorized to access this page.</p>
          <a href="/active-membership">Return to Register</a>
        </div>
      </main>
    );
  }



// READ EXCEL FILE
const handleExcelUpload = async (e) => {
  const file = e.target.files?.[0];

  if (!file) return;

  setError("");
  setNotice("");
  setImportMessage("");
  setExcelRows([]);
  setExcelColumns([]);

  try {
    const buffer = await file.arrayBuffer();

    const workbook = XLSX.read(buffer, {
      type: "array"
    });

    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    if (!sheet) {
      throw new Error("No worksheet found in this Excel file.");
    }

    const data = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      raw: false
    });

    if (!data.length || !data[0].length) {
      throw new Error("The Excel file contains no column headers.");
    }

    // EXTRACT EXCEL HEADERS
    const headers = data[0].map((header, index) => ({
      index,
      label: String(header || "").trim() ||
        `Unnamed Column ${index + 1}`
    }));

    // EXTRACT ALL DATA ROWS
    const rows = data
      .slice(1)
      .filter(row =>
        row.some(value => String(value ?? "").trim() !== "")
      );

    if (!rows.length) {
      throw new Error("No member records found below the headers.");
    }

    setExcelColumns(headers);
    setExcelRows(rows);
    setExcelFileName(file.name);

    // DEFAULT COLUMN MAPPING
    setNameColumn("0");
    setContributionColumn(
      headers.length > 1 ? "1" : ""
    );

    setImportMessage(
      `${rows.length.toLocaleString()} records detected successfully.`
    );

  } catch (err) {
    console.error("Excel processing:", err);
    setError(err.message || "Unable to read Excel file.");
  }

  // Allow uploading the same file again
  e.target.value = "";
};


// PROCESS ALL EXCEL RECORDS
const importExcelRecords = async () => {

  if (importingExcel) return;

  if (!excelRows.length || !excelColumns.length) {
    setError("Upload an Excel file first.");
    return;
  }

  if (
    nameColumn === "" ||
    contributionColumn === "" ||
    nameColumn === contributionColumn
  ) {
    setError("Select different columns for member name and contribution.");
    return;
  }

  // CONVERT EXCEL ROWS INTO DATABASE RECORDS
  const records = excelRows.map((row, index) => {

    const name = String(
      row[Number(nameColumn)] ?? ""
    ).trim();

    const rawAmount = String(
      row[Number(contributionColumn)] ?? ""
    ).trim();

    // Remove currency symbols and thousands separators
    const cleanedAmount = rawAmount.replace(
      /[^\d.-]/g,
      ""
    );

    const amount = cleanedAmount === ""
      ? 0
      : Number(cleanedAmount);

    return {
      full_name: name,
      total_contributed: amount,
      excelRow: index + 2
    };
  });

  // VALIDATE EVERY RECORD BEFORE INSERTING ANY
  const invalidRecords = records.filter(member =>
    !member.full_name ||
    !Number.isFinite(member.total_contributed) ||
    member.total_contributed < 0
  );

  if (invalidRecords.length) {
    setError(
      `${invalidRecords.length} invalid records found. ` +
      `Check the selected columns and Excel data. ` +
      `First invalid Excel row: ${invalidRecords[0].excelRow}.`
    );
    return;
  }

  const databaseRecords = records.map(
    ({ excelRow, ...member }) => member
  );

  setImportingExcel(true);
  setImportProgress(0);
  setError("");
  setNotice("");

  const BATCH_SIZE = 500;
  let imported = 0;

  try {

    // INSERT ALL RECORDS IN BATCHES
    for (
      let i = 0;
      i < databaseRecords.length;
      i += BATCH_SIZE
    ) {

      const batch = databaseRecords.slice(
        i,
        i + BATCH_SIZE
      );

      const { error } = await supabase
        .from("active_members")
        .insert(batch);

      if (error) throw error;

      imported += batch.length;

      setImportProgress(
        Math.round(
          (imported / databaseRecords.length) * 100
        )
      );

      setImportMessage(
        `Imported ${imported.toLocaleString()} of ` +
        `${databaseRecords.length.toLocaleString()} records`
      );
    }

    setNotice(
      `${imported.toLocaleString()} members imported successfully.`
    );

    setExcelRows([]);
    setExcelColumns([]);
    setExcelFileName("");
    setNameColumn("0");
    setContributionColumn("");

    requestRef.current++;
    busyRef.current = false;

    await loadMembers(true);
    await fetchStatistics();

  } catch (err) {

    console.error("Excel import:", err);

    setError(
      `Import stopped after ${imported.toLocaleString()} records. ` +
      `${imported > 0
        ? "Some records were already saved. Do not re-upload the entire file without checking for duplicates."
        : (err.message || "Unable to import records.")}`
    );

  } finally {
    setImportingExcel(false);
  }
};



  return (
    <main className="membershipPage">

      {/* HEADER */}
      <header className="membershipHeader">
        <div className="membershipHeaderTop">

          <div className="universityBrand">
            <div className="universityLogo">
              <img src="/alupeLogo.jpg" alt="Alupe University" />
            </div>
            <div>
              <h2>ALUPE UNIVERSITY</h2>
              <p>WELFARE ADMINISTRATION</p>
            </div>
          </div>

          <a href="/active-membership" className="membershipAdminBtn">
            <i className="fa-solid fa-arrow-left"></i>
            Public Register
          </a>

        </div>

        <div className="membershipHero">
          <span className="membershipLabel">ADMINISTRATION PANEL</span>
          <h1>Membership Management</h1>
          <p>Manage members and welfare contributions.</p>
        </div>
      </header>

      <section className="membershipContainer">

        {/* STATISTICS */}
        <div className="membershipStats">

          <div className="membershipStatCard">
            <div className="statIcon purple">
              <i className="fa-solid fa-users"></i>
            </div>
            <div>
              <span>Total Members</span>
              <h2>{totalMembers.toLocaleString("en-KE")}</h2>
            </div>
          </div>

          <div className="membershipStatCard">
            <div className="statIcon green">
              <i className="fa-solid fa-wallet"></i>
            </div>
            <div>
              <span>Total Contributions</span>
              <h2>{formatMoney(totalContributions)}</h2>
            </div>
          </div>

        </div>


{/* EXCEL BULK IMPORT */}
<section className="adminAddSection excelImportSection">

  <div className="adminSectionTitle">
    <h2>
      <i className="fa-solid fa-file-excel"></i>
      Import Members from Excel
    </h2>

    <p>
      Upload an Excel register and match its columns
      to the membership database.
    </p>
  </div>

  {/* FILE UPLOAD */}
  <div className="excelUploadArea">

    <label className="excelUploadLabel">

      <i className="fa-solid fa-cloud-arrow-up"></i>

      <strong>Choose Excel File</strong>

      <span>
        Supported formats: .xlsx and .xls
      </span>

      <input
        type="file"
        accept=".xlsx,.xls"
        onChange={handleExcelUpload}
        disabled={importingExcel}
        hidden
      />

    </label>

    {excelFileName && (
      <div className="excelFileInfo">

        <i className="fa-solid fa-file-excel"></i>

        <div>
          <strong>{excelFileName}</strong>
          <span>
            {excelRows.length.toLocaleString()} records detected
          </span>
        </div>

      </div>
    )}

  </div>


  {/* COLUMN MAPPING */}
  {excelColumns.length > 0 && (

    <div className="excelMappingSection">

      <h3>
        <i className="fa-solid fa-table-columns"></i>
        Match Excel Columns
      </h3>

      <p>
        Select the Excel column containing each required
        membership field.
      </p>

      <div className="excelMappingGrid">

        {/* MEMBER NAME */}
        <div className="excelMappingField">

          <label>Member Full Name</label>

          <select
            value={nameColumn}
            onChange={e => setNameColumn(e.target.value)}
            disabled={importingExcel}
          >

            {excelColumns.map(column => (
              <option
                key={column.index}
                value={String(column.index)}
              >
                Column {column.index + 1} — {column.label}
              </option>
            ))}

          </select>

        </div>


        {/* CONTRIBUTION */}
        <div className="excelMappingField">

          <label>Total Contributed (KSh)</label>

          <select
            value={contributionColumn}
            onChange={e =>
              setContributionColumn(e.target.value)
            }
            disabled={importingExcel}
          >

            <option value="">
              Select Excel column
            </option>

            {excelColumns.map(column => (
              <option
                key={column.index}
                value={String(column.index)}
              >
                Column {column.index + 1} — {column.label}
              </option>
            ))}

          </select>

        </div>

      </div>


      {/* AVAILABLE EXCEL HEADERS */}
      <div className="excelHeaders">

        <h4>Detected Excel Headers</h4>

        <div className="excelHeaderList">

          {excelColumns.map(column => (
            <div key={column.index} className="excelHeaderItem">

              <span>
                Column {column.index + 1}
              </span>

              <strong>{column.label}</strong>

            </div>
          ))}

        </div>

      </div>


      {/* RECORD PREVIEW */}
      <div className="excelPreview">

        <h3>
          <i className="fa-solid fa-eye"></i>
          Import Preview
        </h3>

        <p>
          Showing the first {Math.min(5, excelRows.length)}
          {" "}of {excelRows.length.toLocaleString()} records.
        </p>

        <div className="adminTableWrapper">

          <table className="adminMembersTable">

            <thead>
              <tr>
                <th>#</th>
                <th>MEMBER NAME</th>
                <th>TOTAL CONTRIBUTED (KSH)</th>
              </tr>
            </thead>

            <tbody>

              {excelRows.slice(0, 5).map((row, index) => (

                <tr key={index}>

                  <td>{index + 1}</td>

                  <td>
                    {String(
                      row[Number(nameColumn)] ?? ""
                    )}
                  </td>

                  <td>
                    {String(
                      row[Number(contributionColumn)] ?? ""
                    )}
                  </td>

                </tr>

              ))}

            </tbody>

          </table>

        </div>

      </div>


      {/* IMPORT PROGRESS */}
      {importingExcel && (

        <div className="excelProgress">

          <div className="excelProgressText">
            <span>Importing records...</span>
            <strong>{importProgress}%</strong>
          </div>

          <div className="excelProgressTrack">

            <div
              className="excelProgressBar"
              style={{ width: `${importProgress}%` }}
            />

          </div>

          <p>{importMessage}</p>

        </div>

      )}


      {!importingExcel && importMessage && (
        <p className="excelImportMessage">
          {importMessage}
        </p>
      )}


      {/* IMPORT BUTTON */}
      <button
        type="button"
        className="excelImportBtn"
        onClick={importExcelRecords}
        disabled={
          importingExcel ||
          !excelRows.length ||
          nameColumn === "" ||
          contributionColumn === "" ||
          nameColumn === contributionColumn
        }
      >

        <i className="fa-solid fa-file-import"></i>

        {importingExcel
          ? "Importing Records..."
          : `Import All ${excelRows.length.toLocaleString()} Records`}

      </button>

    </div>

  )}

</section>


        {/* ADD MULTIPLE MEMBERS */}
        <section className="adminAddSection">

          <div className="adminSectionTitle">
            <h2>
              <i className="fa-solid fa-user-plus"></i>
              Add Members
            </h2>
            <p>Add several members and save them together.</p>
          </div>

          <form onSubmit={addMembers}>

            {newMembers.map((member, index) => (
              <div className="adminNewMemberRow" key={index}>

                <input
                  type="text"
                  placeholder="Member full name"
                  value={member.full_name}
                  onChange={e =>
                    updateNewMember(index, "full_name", e.target.value)
                  }
                  required
                />

                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Contribution"
                  value={member.total_contributed}
                  onChange={e =>
                    updateNewMember(
                      index,
                      "total_contributed",
                      e.target.value
                    )
                  }
                  required
                />

                <button
                  type="button"
                  className="adminRemoveRow"
                  disabled={newMembers.length === 1}
                  onClick={() => removeNewRow(index)}
                  aria-label="Remove row"
                >
                  <i className="fa-solid fa-trash"></i>
                </button>

              </div>
            ))}

            <div className="adminAddControls">

              <button
                type="button"
                className="adminAnotherBtn"
                onClick={addAnotherRow}
              >
                <i className="fa-solid fa-plus"></i>
                Add Another Member
              </button>

              <button type="submit" disabled={adding}>
                <i className="fa-solid fa-floppy-disk"></i>
                {adding ? "Saving..." : `Save ${newMembers.length} Members`}
              </button>

            </div>
          </form>
        </section>

        {/* MEMBERS REGISTER */}
        <section className="membersSection adminMembersSection">

          <div className="membersSectionHeader">
            <div>
              <h2>Manage Members</h2>
              <p>Edit names and contributions directly.</p>
            </div>
            <span className="memberCount">
              {filteredCount.toLocaleString("en-KE")} Members
            </span>
          </div>

          {/* SEARCH */}
          <div className="membershipSearch">
            <i className="fa-solid fa-magnifying-glass"></i>
            <input
              type="search"
              placeholder="Search member by name..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" onClick={() => setSearch("")}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            )}
          </div>

          {/* SORT */}
          <div className="membershipSort">
            <label htmlFor="adminSort">
              <i className="fa-solid fa-arrow-down-wide-short"></i>
              Sort members:
            </label>
            <select
              id="adminSort"
              value={sortOrder}
              onChange={e => setSortOrder(e.target.value)}
            >
              <option value="name">Name (A-Z)</option>
              <option value="highest">Highest contribution</option>
              <option value="lowest">Lowest contribution</option>
            </select>
          </div>

          {/* ACTION BUTTONS - ABOVE TABLE */}
          <div className="adminBulkActions">

            <label className="adminSelectAll">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={e => toggleAll(e.target.checked)}
              />
              Select all loaded
            </label>

            <div className="adminActionButtons">

              <button
                type="button"
                className="adminDeleteBtn"
                disabled={!selected.length || deleting}
                onClick={deleteSelected}
              >
                <i className="fa-solid fa-trash"></i>
                {deleting ? "Deleting..." : `Delete (${selected.length})`}
              </button>

              <button
                type="button"
                className="adminSaveBtn"
                disabled={!dirtyMembers.length || saving}
                onClick={saveChanges}
              >
                <i className="fa-solid fa-floppy-disk"></i>
                {saving
                  ? "Saving..."
                  : `Save Changes (${dirtyMembers.length})`}
              </button>

            </div>
          </div>

          {/* FEEDBACK */}
          {notice && (
            <div className="adminNotice">
              <i className="fa-solid fa-circle-check"></i>
              {notice}
            </div>
          )}

          {error && (
            <div className="adminError">
              <i className="fa-solid fa-circle-exclamation"></i>
              {error}
            </div>
          )}

          {/* EDITABLE TABLE */}
          <div className="adminTableWrapper">

            <table className="adminMembersTable">

              <thead>
                <tr>
                  <th>Select</th>
                  <th>#</th>
                  <th>MEMBER NAME</th>
                  <th>TOTAL CONTRIBUTED (KSH)</th>
                </tr>
              </thead>
              <tbody>

                {loading ? (
                  <tr>
                    <td colSpan="4" className="adminTableMessage">
                      <i className="fa-solid fa-spinner fa-spin"></i>
                      Loading members...
                    </td>
                  </tr>
                ) : members.length === 0 ? (
                  <tr>
                    <td colSpan="4" className="adminTableMessage">
                      No members found.
                    </td>
                  </tr>
                ) : (
                  members.map((member, index) => (
                    <tr
                      key={member.id}
                      className={
                        dirtyMembers.some(m => m.id === member.id)
                          ? "adminEditedRow"
                          : ""
                      }
                    >
                  <td className="adminCheckColumn">
                        <input
                          type="checkbox"
                          checked={selected.includes(member.id)}
                          onChange={() => toggleMember(member.id)}
                          aria-label={`Select ${member.full_name}`}
                        />
                      </td>

                      <td className="adminRowNumber">
                        {index + 1}
                      </td>

                      <td>
                        <input
                          className="adminTableInput adminNameInput"
                          type="text"
                          value={member.full_name || ""}
                          onChange={e =>
                            updateMember(
                              member.id,
                              "full_name",
                              e.target.value
                            )
                          }
                        />
                      </td>

                      <td>
                <input
                          className="adminTableInput adminAmountInput"
                          type="number"
                          min="0"
                          step="0.01"
                          value={member.total_contributed ?? ""}
                          onChange={e =>
                            updateMember(
                              member.id,
                              "total_contributed",
                              e.target.value
                            )
                          }
                        />
                      </td>

                    </tr>
                  ))
                )}

              </tbody>
            </table>
          </div>
          {/* INFINITE SCROLL */}
          <div ref={sentinelRef} className="membersSentinel">

            {loadingMore && (
              <span>
                <i className="fa-solid fa-spinner fa-spin"></i>
                Loading more members...
              </span>
            )}

            {!loading && !hasMore && members.length > 0 && (
              <span>You've reached the end of the register.</span>
            )}

          </div>

        </section>

        <footer className="membershipFooter">
          <p>Alupe University · Welfare Administration</p>
          <span>Powered by CampusZone</span>
        </footer>

      </section>
    </main>
  );
}

