using System.Linq.Expressions;
using CollegePortal.Application.DTOs;
using CollegePortal.Application.Services;
using CollegePortal.Domain.Entities;
using CollegePortal.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace CollegePortal.Infrastructure.Services;

public class TeacherReviewService(CollegePortalDbContext db) : ITeacherReviewService
{
    private const int PageSize = 10;

    private static readonly Expression<Func<TeacherReview, TeacherReviewDto>> ToDto =
        review => new TeacherReviewDto(review.Id, review.IsAnonymous ? null : review.Author.DisplayName,
            review.Rating, review.Text, review.IsAnonymous, review.UpdatedAt);

    public async Task<TeacherReviewsDto?> GetAsync(Guid teacherId, Guid authorId, int page, CancellationToken ct)
    {
        if (!await db.CollegeTeachers.AnyAsync(teacher => teacher.Id == teacherId, ct))
            return null;

        var reviews = db.TeacherReviews.AsNoTracking()
            .Where(review => review.TeacherId == teacherId && review.Author.IsActive);
        var items = await reviews.OrderByDescending(review => review.UpdatedAt).ThenByDescending(review => review.Id)
            .Skip((page - 1) * PageSize).Take(PageSize + 1).Select(ToDto).ToListAsync(ct);
        var mine = await reviews.Where(review => review.AuthorId == authorId).Select(ToDto).SingleOrDefaultAsync(ct);
        return new(items.Take(PageSize).ToArray(), items.Count > PageSize, mine);
    }

    public async Task<bool> SaveAsync(Guid teacherId, Guid authorId, int rating, string text, bool isAnonymous, CancellationToken ct)
    {
        text = TextSanitizer.Clean(text);
        if (rating is < 1 or > 5 || text.Length is < 1 or > 1500)
            throw new ArgumentException("Выберите оценку от 1 до 5 и напишите отзыв до 1500 символов.");
        if (!await db.CollegeTeachers.AnyAsync(teacher => teacher.Id == teacherId, ct))
            return false;

        var review = await db.TeacherReviews.SingleOrDefaultAsync(
            review => review.TeacherId == teacherId && review.AuthorId == authorId, ct);
        if (review is null)
        {
            review = new TeacherReview { Id = Guid.NewGuid(), TeacherId = teacherId, AuthorId = authorId };
            db.TeacherReviews.Add(review);
        }

        review.Rating = rating;
        review.Text = text;
        review.IsAnonymous = isAnonymous;
        review.UpdatedAt = DateTime.UtcNow;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
            { SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: "IX_TeacherReviews_TeacherId_AuthorId" })
        {
            throw new DbUpdateConcurrencyException("The same author concurrently reviewed this teacher.", ex);
        }
        return true;
    }

    public async Task DeleteAsync(Guid teacherId, Guid authorId, CancellationToken ct)
    {
        var review = await db.TeacherReviews.SingleOrDefaultAsync(
            review => review.TeacherId == teacherId && review.AuthorId == authorId, ct);
        if (review is null)
            return;

        db.TeacherReviews.Remove(review);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            // A concurrent request already removed the same review.
        }
    }
}
