
import "@fortawesome/fontawesome-free/css/all.min.css";
import { useState, useEffect, useRef, useCallback } from "react";
import supabase from "../supabaseClient.js";
import "../styles/PublicMembership.css";

const PAGE_SIZE = 30;

export default function PublicMembership() {
  const [members, setMembers] = useState([]);
  const [totalMembers, setTotalMembers] = useState(0);
  const [totalContributions, setTotalContributions] = useState(0);

  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState("name");

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState("");

  const [sessionChecked, setSessionChecked] = useState(false);

  const sentinelRef = useRef(null);
  const offsetRef = useRef(0);
  const busyRef = useRef(false);
  const searchRef = useRef("");
  const sortRef = useRef("name");
  const hasMoreRef = useRef(true);
  const requestRef = useRef(0);

  const formatMoney = (amount) =>
    `KSh ${Number(amount || 0).toLocaleString("en-KE")}`;

  // Check CampusZone authentication and admin authorization
  useEffect(() => {
  const checkAdmin = async (session) => {
    if (!session?.user) {
      setIsAdmin(false);
      setSessionChecked(true);
      return;
    }

    const { data, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("user_id", session.user.id)
      .single();

    if (error) {
      console.error(error);
      setIsAdmin(false);
    } else {
      setIsAdmin(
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

  return () => subscription.unsubscribe();
}, []);

  // Fetch dashboard statistics
  const fetchStatistics = useCallback(async () => {
    const { data, error } = await supabase.rpc(
      "get_membership_statistics"
    );

    if (error) {
      console.error("Statistics error:", error);
      return;
    }

    if (data && data.length > 0) {
      setTotalMembers(Number(data[0].total_members));
      setTotalContributions(
        Number(data[0].total_contributions)
      );
    }
  }, []);

  // Load members using pagination and sorting
  const loadMembers = useCallback(async (reset = false) => {
    if (busyRef.current) return;
    if (!reset && !hasMoreRef.current) return;

    busyRef.current = true;

    if (reset) {
      setLoading(true);
      setError("");
      offsetRef.current = 0;
      hasMoreRef.current = true;
      setHasMore(true);
    } else {
      setLoadingMore(true);
    }

    const requestId = ++requestRef.current;
    const currentSearch = searchRef.current;
    const currentSort = sortRef.current;

    const from = reset ? 0 : offsetRef.current;

    try {
      let query = supabase
        .from("active_members")
        .select("id, full_name, total_contributed", {
          count: "exact"
        });

      // Apply sorting
      if (currentSort === "highest") {
        query = query
          .order("total_contributed", {
            ascending: false,
            nullsFirst: false
          })
          .order("full_name", { ascending: true });
      } else if (currentSort === "lowest") {
        query = query
          .order("total_contributed", {
            ascending: true,
            nullsFirst: false
          })
          .order("full_name", { ascending: true });
      } else {
        query = query.order("full_name", {
          ascending: true
        });
      }

      // Apply search
      if (currentSearch.trim()) {
        query = query.ilike(
          "full_name",
          `%${currentSearch.trim()}%`
        );
      }

      // Apply pagination
      query = query.range(
        from,
        from + PAGE_SIZE - 1
      );

      const { data, error: queryError } = await query;

      if (requestId !== requestRef.current) return;

      if (queryError) throw queryError;

      setMembers((previous) =>
        reset ? data : [...previous, ...data]
      );

      offsetRef.current = from + data.length;

      const moreAvailable = data.length === PAGE_SIZE;

      hasMoreRef.current = moreAvailable;
      setHasMore(moreAvailable);

    } catch (err) {
      console.error("Failed to load members:", err);
      setError("Unable to load members. Please try again.");
    } finally {
      if (requestId === requestRef.current) {
        busyRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  // Initial load, search and sorting
  useEffect(() => {
    searchRef.current = search;
    sortRef.current = sortOrder;

    loadMembers(true);
    fetchStatistics();

    return () => {
      requestRef.current++;
      busyRef.current = false;
    };
  }, [search, sortOrder, loadMembers, fetchStatistics]);

  // Infinite scrolling
  useEffect(() => {
    const sentinel = sentinelRef.current;

    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          loadMembers(false);
        }
      },
      {
        root: null,
        rootMargin: "250px",
        threshold: 0
      }
    );

    observer.observe(sentinel);

    return () => observer.disconnect();
  }, [loadMembers]);

  return (
    <main className="membershipPage">

      <header className="membershipHeader">
        <div className="membershipHeaderTop">

          <div className="universityBrand">
            <div className="universityLogo">
              <img src="/alupeLogo.jpg" alt="Alupe University logo" />
            </div>

            <div>
              <h2>ALUPE UNIVERSITY</h2>
              <p>ACTIVE MEMBERSHIP CONTRIBUTIONS</p>
            </div>
          </div>

          {isAdmin && sessionChecked && (
            <a
              href="/active-membership-admin"
              className="membershipAdminBtn"
            >
              <i className="fa-solid fa-user-shield"></i>
              Admin
            </a>
          )}

        </div>

        <div className="membershipHero">
          <span className="membershipLabel">
            MEMBERSHIP REGISTER
          </span>

          <h1>Welfare Docket Active Members</h1>

          <p>
            View member contributions and follow the progress
            of Active Welfare Docket Members.
          </p>
        </div>
      </header>

      <section className="membershipContainer">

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

        <section className="membersSection">

          <div className="membersSectionHeader">
            <div>
              <h2>Active Membership Register</h2>
            </div>

            <span className="memberCount">
              {totalMembers.toLocaleString("en-KE")} Members
            </span>
          </div>

          <div className="membershipSearch">
            <i className="fa-solid fa-magnifying-glass"></i>

            <input
              type="search"
              placeholder="Search member by name . . ."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            )}
          </div>

          {/* Sorting option */}
          <div className="membershipSort">
            <label htmlFor="memberSort">
              <i className="fa-solid fa-arrow-down-wide-short"></i>
              Sort members:
            </label>

            <select
              id="memberSort"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            >
              <option value="name">Name (A–Z)</option>
              <option value="highest">
                Highest contribution
              </option>
              <option value="lowest">
                Lowest contribution
              </option>
            </select>
          </div>

          <div className="membersTable">

            <div className="membersTableHeader">
              <span>MEMBER NAME</span>
              <span>TOTAL CONTRIBUTED</span>
            </div>

            {loading ? (
              <div className="membershipLoading">
                <i className="fa-solid fa-spinner fa-spin"></i>
                <span>Loading members...</span>
              </div>
            ) : error ? (
              <div className="membershipEmpty">
                <i className="fa-solid fa-circle-exclamation"></i>
                <p>{error}</p>

                <button onClick={() => loadMembers(true)}>
                  Try again
                </button>
              </div>
            ) : members.length === 0 ? (
              <div className="membershipEmpty">
                <i className="fa-solid fa-users"></i>
                <p>No members found.</p>
              </div>
            ) : (
              members.map((member, index) => (
                <div className="memberRow" key={member.id}>

                  <div className="memberIdentity">
                    <div className="memberAvatar">
                      {(member.full_name || "?")
                        .trim()
                        .charAt(0)
                        .toUpperCase()}
                    </div>

                    <div>
                      <h3>{member.full_name}</h3>
                      <span>
                        Member #{index + 1 + (0)}
                      </span>
                    </div>
                  </div>

                  <div className="memberContribution">
                    {formatMoney(member.total_contributed)}
                  </div>

                </div>
              ))
            )}

            <div ref={sentinelRef} className="membersSentinel">

              {loadingMore && (
                <span>
                  <i className="fa-solid fa-spinner fa-spin"></i>
                  Loading more members...
                </span>
              )}

              {!loading && !hasMore && members.length > 0 && (
                <span>
                  You've reached the end of the register.
                </span>
              )}

            </div>

          </div>

        </section>

        <footer className="membershipFooter">
          <p>
            Alupe University · Active Membership Register
          </p>
          <span>Powered by CampusZone</span>
        </footer>

      </section>

    </main>
  );
}

