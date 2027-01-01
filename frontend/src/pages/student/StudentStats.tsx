import { logError } from "@/lib/logger";
import { useEffect, useState } from "react";
import { useApi } from "../../hooks/useApi";
import { compareValues, useSort } from "../../hooks/useSort";
import { ItemClassBadge, ScoreBar, StarRating, VoteCount } from "../../components/common/DishCells";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from "../../components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../components/ui/table";
import { Badge } from "../../components/ui/badge";
import { Pagination } from "../../components/ui/pagination";
import { Users, FileText, Database, Activity, Search } from "lucide-react";
import { Input } from "../../components/ui/input";
import { Notice } from "../../components/ui/notice";
import { Modal } from "../../components/ui/modal";
import { SortableHead } from "../../components/ui/sortable-head";

const ITEMS_PER_PAGE = 15;

export default function StudentStats() {
  const { request } = useApi();
  const [stats, setStats] = useState<any>(null);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const { sortConfig, handleSort } = useSort();
  const [currentPage, setCurrentPage] = useState(1);

  const [reviewsModal, setReviewsModal] = useState<{
    dish: any;
    reviews: any[];
    loading: boolean;
  } | null>(null);

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    setIsLoading(true);
    try {
      const data = await request("/student/stats");
      setStats(data);
    } catch (err: any) {
      setError(err.message || "Failed to load stats");
    } finally {
      setIsLoading(false);
    }
  };

  const dishes =
    stats?.dishCatalog?.filter(
      (dish: any) =>
        dish.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        dish.category.toLowerCase().includes(searchTerm.toLowerCase()),
    ) || [];

  if (sortConfig) {
    const { key, direction } = sortConfig;
    dishes.sort((a: any, b: any) => compareValues(a[key], b[key], direction));
  }
  const paginatedDishes = dishes.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);
  const sortProps = { sortConfig, onSort: handleSort };

  const openReviewsModal = async (dish: any) => {
    setReviewsModal({ dish, reviews: [], loading: true });
    try {
      const data = await request(`/reviews/dish/${dish.id || dish._id}`);
      setReviewsModal({ dish, reviews: data.reviews, loading: false });
    } catch (err) {
      logError('APP', 'Failed to load the reviews', err);
      setReviewsModal({ dish, reviews: [], loading: false });
    }
  };

  return (
    <div className="space-y-8 pb-32">
      <section className="mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-headline text-ink">
            Hostel Statistics & Transparency
          </h1>
          <p className="text-body text-muted mt-1">
            Real-time data on student voting, active rules, and the complete
            dish catalog.
          </p>
        </div>
      </section>

      {error && <Notice tone="error">{error}</Notice>}

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="h-32"></Card>
          <Card className="h-32"></Card>
        </div>
      ) : stats ? (
        <div className="space-y-6">
          {/* Top Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card className="flex flex-col justify-center">
              <CardHeader>
                <CardTitle className="text-card-title flex items-center gap-2">
                  <Users className="w-5 h-5 text-muted" />
                  Voting Participation
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-4">
                  <div className="flex justify-between items-center border-b border-hairline pb-2">
                    <span className="text-body text-muted">Total Students</span>
                    <span className="text-headline font-mono text-ink">{stats.totalStudents}</span>
                  </div>
                  <div className="flex justify-between items-center pb-2">
                    <span className="text-body text-muted flex items-center gap-2"><Activity className="w-4 h-4" /> Active Voters</span>
                    <span className="text-headline font-mono text-ink">{stats.activeVotingStudents}</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="flex flex-col max-h-64">
              <CardHeader className="pb-3 border-b border-hairline">
                <CardTitle className="text-card-title flex items-center gap-2">
                  <FileText className="w-5 h-5 text-muted" />
                  Active Rules
                  <Badge variant="secondary" className="ml-auto">{stats.constraints?.length || 0}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-y-auto pt-3! flex-1">
                {stats.constraints?.length > 0 ? (
                  <div className="flex flex-col gap-3">
                    {stats.constraints.map((c: any, idx: number) => (
                      <div key={idx} className="flex gap-2 items-start border-b border-hairline last:border-0 pb-2 last:pb-0">
                        <span className="text-body-sm text-ink leading-tight">{c.sourcePhrase}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-6 text-muted text-body-sm">No active rules.</div>
                )}
              </CardContent>
            </Card>
          </div>
          {/* Full Dish Catalog & Votes */}
          <Card>
            <CardHeader className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <CardTitle className="flex items-center gap-2 text-card-title">
                  <Database className="w-5 h-5 text-muted" />
                  Full Dish Catalog & Votes
                </CardTitle>
                <p className="text-body-sm text-muted mt-1">
                  See the raw vote counts for every dish in the database.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <Input
                  placeholder="Search dishes..."
                  className="pl-9 w-full"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>
            </CardHeader>
            <CardContent className="p-0! flex flex-col">
              {dishes.length > 0 && (
                <Pagination
                  currentPage={currentPage}
                  totalPages={Math.ceil(dishes.length / ITEMS_PER_PAGE)}
                  onPageChange={setCurrentPage}
                  totalItems={dishes.length}
                  itemsPerPage={ITEMS_PER_PAGE}
                />
              )}
              <Table>
                <TableHeader className="bg-surface-soft">
                  <TableRow>
                    <SortableHead label="Dish Name" sortKey="name" {...sortProps} className="sticky left-0 z-10 bg-surface-soft sticky-divider hover:bg-surface" />
                    <SortableHead label="Meal Type" sortKey="mealType" {...sortProps} />
                    <SortableHead label="Category" sortKey="category" {...sortProps} />
                    <SortableHead label="Type" sortKey="type" {...sortProps} />
                    <SortableHead label="Rating" sortKey="avgRating" {...sortProps} />
                    <SortableHead label="Price" sortKey="priceScore" {...sortProps} />
                    <SortableHead label="Health" sortKey="healthScore" {...sortProps} />
                    <TableHead>Tags</TableHead>
                    <SortableHead label="Status" sortKey="status" {...sortProps} />
                    <SortableHead label="Votes" sortKey="totalVotes" {...sortProps} />
                    <TableHead>Reviews</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dishes.length > 0 ? (
                    paginatedDishes.map((dish: any) => (
                      <TableRow
                        key={dish.id}
                        className="cursor-pointer"
                        onClick={() => openReviewsModal(dish)}
                      >
                        <TableCell className="text-ink whitespace-nowrap sticky left-0 z-10 bg-canvas group-hover:bg-surface-soft sticky-divider">
                          {dish.name}
                        </TableCell>
                        <TableCell className="text-muted whitespace-nowrap">{dish.mealType}</TableCell>
                        <TableCell className="text-muted">{dish.category || "-"}</TableCell>
                        <TableCell className="text-muted"><ItemClassBadge itemClass={dish.type} /></TableCell>
                        <TableCell>
                          <StarRating rating={dish.avgRating !== "-" ? dish.avgRating : null} />
                        </TableCell>
                        <TableCell><ScoreBar label="Price" score={dish.priceScore} /></TableCell>
                        <TableCell><ScoreBar label="Health" score={dish.healthScore} /></TableCell>
                        <TableCell className="truncate max-w-[150px]" title={dish.tags?.join(", ")}>
                          {dish.tags?.join(", ") || "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant={dish.status === "ACTIVE" ? "success" : "outline"}>{dish.status}</Badge>
                        </TableCell>
                        <TableCell>
                          <VoteCount votes={dish.totalVotes} voters={stats.activeVotingStudents} />
                        </TableCell>
                        <TableCell className="text-muted"><span className="text-data">{dish.numRatings || 0}</span></TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={11}
                        className="h-24 text-muted"
                      >
                        No dishes found matching your search.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* DISH REVIEWS MODAL */}
      <Modal
        isOpen={!!reviewsModal}
        onClose={() => setReviewsModal(null)}
        title={`Reviews for ${reviewsModal?.dish?.name || "Dish"}`}
      >
        <div className="p-4">
          {reviewsModal?.loading ? (
            <div className="text-center text-muted text-body py-8">
              Loading reviews...
            </div>
          ) : reviewsModal?.reviews.length === 0 ? (
            <div className="text-center text-muted text-body py-8">
              No reviews yet for this dish.
            </div>
          ) : (
            <div className="space-y-3 max-h-[60vh] overflow-y-auto">
              {reviewsModal?.reviews.map((r: any) => (
                <div
                  key={r._id}
                  className="p-3 bg-canvas border border-hairline rounded"
                >
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-body-sm text-ink">Student</span>
                    <span className="text-data text-ink">
                      ★ {r.rating}
                    </span>
                  </div>
                  {r.comment && (
                    <p className="text-body-sm text-muted">{r.comment}</p>
                  )}
                  <div className="text-body-xs text-muted mt-2">
                    Served on {new Date(r.servedOn).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
