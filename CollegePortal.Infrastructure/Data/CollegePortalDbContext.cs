using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using CollegePortal.Domain.Entities;

namespace CollegePortal.Infrastructure.Data;

public class CollegePortalDbContext : IdentityDbContext<ApplicationUser, IdentityRole<Guid>, Guid>
{
    public CollegePortalDbContext(DbContextOptions<CollegePortalDbContext> options)
        : base(options)
    {
    }

    public DbSet<StudentProfile> StudentProfiles => Set<StudentProfile>();
    public DbSet<StudyGroup> StudyGroups => Set<StudyGroup>();
    public DbSet<Announcement> Announcements => Set<Announcement>();
    public DbSet<NewsComment> NewsComments => Set<NewsComment>();
    public DbSet<Assignment> Assignments => Set<Assignment>();
    public DbSet<KkepikSchedule> KkepikSchedules => Set<KkepikSchedule>();
    public DbSet<AdminAuditLog> AdminAuditLogs => Set<AdminAuditLog>();
    public DbSet<Club> Clubs => Set<Club>();
    public DbSet<ClubMember> ClubMembers => Set<ClubMember>();
    public DbSet<ClubMessage> ClubMessages => Set<ClubMessage>();
    public DbSet<CollegeTeacher> CollegeTeachers => Set<CollegeTeacher>();
    public DbSet<TeacherReview> TeacherReviews => Set<TeacherReview>();
    public DbSet<CollegeFreeAudienceSnapshot> CollegeFreeAudienceSnapshots => Set<CollegeFreeAudienceSnapshot>();
    public DbSet<Building> Buildings => Set<Building>();
    public DbSet<Auditorium> Auditoriums => Set<Auditorium>();
    public DbSet<Discipline> Disciplines => Set<Discipline>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<UserPermission> UserPermissions => Set<UserPermission>();
    public DbSet<UserAuthProvider> UserAuthProviders => Set<UserAuthProvider>();
    public DbSet<EmailLoginCode> EmailLoginCodes => Set<EmailLoginCode>();
    public DbSet<GameScore> GameScores => Set<GameScore>();
    public DbSet<PushSubscription> PushSubscriptions => Set<PushSubscription>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<NotificationPreference> NotificationPreferences => Set<NotificationPreference>();
    public DbSet<Chat> Chats => Set<Chat>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<ChatUpload> ChatUploads => Set<ChatUpload>();
    public DbSet<AgentTurn> AgentTurns => Set<AgentTurn>();
    public DbSet<UserAchievement> UserAchievements => Set<UserAchievement>();
    public DbSet<Referral> Referrals => Set<Referral>();
    public DbSet<UserPurchase> UserPurchases => Set<UserPurchase>();
    public DbSet<CoinTransaction> CoinTransactions => Set<CoinTransaction>();
    public DbSet<Word404Word> Word404Words => Set<Word404Word>();
    public DbSet<Word404Round> Word404Rounds => Set<Word404Round>();
    public DbSet<Word404Guess> Word404Guesses => Set<Word404Guess>();
    public DbSet<KnowledgeFile> KnowledgeFiles => Set<KnowledgeFile>();
    public DbSet<KnowledgeFolder> KnowledgeFolders => Set<KnowledgeFolder>();
    public DbSet<MarketListing> MarketListings => Set<MarketListing>();
    public DbSet<MarketPhoto> MarketPhotos => Set<MarketPhoto>();
    public DbSet<MarketReview> MarketReviews => Set<MarketReview>();
    public DbSet<Connect4Game> Connect4Games => Set<Connect4Game>();
    public DbSet<Connect4Move> Connect4Moves => Set<Connect4Move>();
    public DbSet<Connect4QueueEntry> Connect4QueueEntries => Set<Connect4QueueEntry>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        builder.Entity<AgentTurn>(entity =>
        {
            entity.HasKey(t => new { t.UserId, t.RequestId });
            entity.HasIndex(t => new { t.UserId, t.CreatedAt });
            entity.HasOne<ApplicationUser>().WithMany().HasForeignKey(t => t.UserId);
        });

        builder.Entity<TeacherReview>(entity =>
        {
            entity.Property(e => e.Text).HasMaxLength(1500);
            entity.HasIndex(e => new { e.TeacherId, e.AuthorId }).IsUnique();
            entity.HasIndex(e => new { e.TeacherId, e.UpdatedAt, e.Id });
            entity.ToTable(table => table.HasCheckConstraint("CK_TeacherReviews_Rating", "\"Rating\" BETWEEN 1 AND 5"));
        });

        builder.Entity<MarketListing>(entity =>
        {
            entity.Property(e => e.Title).HasMaxLength(120);
            entity.Property(e => e.Description).HasMaxLength(3000);
            entity.Property(e => e.TelegramUserName).HasMaxLength(32);
            entity.Property(e => e.Version).IsConcurrencyToken();
            entity.HasIndex(e => new { e.CreatedAt, e.Id });
            entity.HasIndex(e => new { e.SellerId, e.CreatedAt, e.Id });
        });

        builder.Entity<MarketPhoto>(entity =>
        {
            entity.Property(e => e.ContentType).HasMaxLength(20);
            entity.HasIndex(e => new { e.ListingId, e.Position });
        });

        builder.Entity<MarketReview>(entity =>
        {
            entity.HasKey(e => new { e.SellerId, e.AuthorId });
            entity.Property(e => e.Text).HasMaxLength(1500);
            entity.HasOne<ApplicationUser>().WithMany().HasForeignKey(e => e.SellerId);
            entity.HasIndex(e => new { e.SellerId, e.UpdatedAt, e.AuthorId });
            entity.ToTable(table =>
            {
                table.HasCheckConstraint("CK_MarketReviews_Rating", "\"Rating\" BETWEEN 1 AND 5");
                table.HasCheckConstraint("CK_MarketReviews_OtherAuthor", "\"AuthorId\" <> \"SellerId\"");
            });
        });

        builder.Entity<ApplicationUser>(entity =>
        {
            entity.Property(e => e.DisplayName).HasMaxLength(200);
            entity.Property(e => e.Role).HasMaxLength(50);
            entity.Property(e => e.TelegramUserName).HasMaxLength(100);
            entity.Property(e => e.ReferralCode).HasMaxLength(16);
            entity.Property(e => e.NicknameColor).HasMaxLength(20);
            entity.Property(e => e.AvatarFrameColor).HasMaxLength(20);
            entity.Property(e => e.ChatBackgroundEffect).HasMaxLength(20);
            entity.Property(e => e.ChatBackgroundTint).HasMaxLength(20);
            entity.Property(e => e.ChatBackgroundImageDataUrl).HasMaxLength(3_000_000);
            entity.Property(e => e.ChatBackgroundBrightness).HasDefaultValue(100);
            entity.Property(e => e.ChatBackgroundSpeed).HasDefaultValue(100);
            entity.Property(e => e.ChatBackgroundOpacity).HasDefaultValue(100);
            entity.Property(e => e.AppTheme).HasMaxLength(20);
            entity.Property(e => e.AppThemeGradientStart).HasMaxLength(7);
            entity.Property(e => e.AppThemeGradientEnd).HasMaxLength(7);
            entity.Property(e => e.AppBackgroundBlur).HasDefaultValue(18);
            entity.Property(e => e.AppBackgroundOpacity).HasDefaultValue(100);
            entity.Property(e => e.AppBackgroundImageDataUrl).HasMaxLength(3_000_000);
            entity.Property(e => e.RegistrationSource).HasConversion<int>();
            entity.Property(e => e.LastAuthMethod).HasConversion<int?>();
            // PostgreSQL allows multiple NULLs in a unique index, so users
            // without a generated code do not collide.
            entity.HasIndex(e => e.ReferralCode).IsUnique();
            entity.HasIndex(e => e.ReferredByUserId);
            entity.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(e => e.ReferredByUserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        builder.Entity<StudentProfile>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.UserId).IsUnique();
            entity.HasIndex(e => e.ExternalStudentId).IsUnique();
            entity.Property(e => e.Bio).HasMaxLength(200);
            entity.Property(e => e.AvatarDataUrl).HasMaxLength(3_000_000);
            entity.Property(e => e.DiaryLogin).HasMaxLength(200);
            entity.Property(e => e.AverageMark).HasPrecision(5, 2);
            entity.HasOne(e => e.User)
                .WithOne(u => u.StudentProfile)
                .HasForeignKey<StudentProfile>(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.StudyGroup)
                .WithMany(g => g.Students)
                .HasForeignKey(e => e.StudyGroupId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<StudyGroup>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Name).HasMaxLength(100);
            entity.Property(e => e.AcademicYear).HasMaxLength(20);
        });

        builder.Entity<KkepikSchedule>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.GroupName).HasMaxLength(100);
            entity.Property(e => e.ScheduleLinesJson).HasMaxLength(10000);
            entity.HasIndex(e => new { e.GroupName, e.Date }).IsUnique();
        });

        builder.Entity<Announcement>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Title).HasMaxLength(500);
            entity.Property(e => e.Body).HasMaxLength(5000);
            // Data URLs can be very long (base64 images), use text type
            entity.Property(e => e.ImageUrl).HasColumnType("text");
            entity.HasOne(e => e.Author)
                .WithMany()
                .HasForeignKey(e => e.AuthorId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<NewsComment>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Text).HasMaxLength(2000);
            entity.HasIndex(e => new { e.AnnouncementId, e.CreatedAt });
            entity.HasOne(e => e.Announcement)
                .WithMany()
                .HasForeignKey(e => e.AnnouncementId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<Assignment>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Title).HasMaxLength(500);
            entity.Property(e => e.Description).HasMaxLength(5000);
            entity.HasOne(e => e.StudyGroup)
                .WithMany(g => g.Assignments)
                .HasForeignKey(e => e.StudyGroupId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.CreatedBy)
                .WithMany()
                .HasForeignKey(e => e.CreatedById)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<AdminAuditLog>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Action).HasMaxLength(100);
            entity.Property(e => e.Details).HasMaxLength(2000);
            entity.HasIndex(e => e.CreatedAt);
            entity.HasOne(e => e.AdminUser)
                .WithMany()
                .HasForeignKey(e => e.AdminUserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<Club>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Name).HasMaxLength(120);
            entity.Property(e => e.Description).HasMaxLength(200);
            entity.Property(e => e.AvatarDataUrl).HasMaxLength(3_000_000);
            entity.Property(e => e.InviteToken).HasMaxLength(64);
            entity.HasIndex(e => e.InviteToken).IsUnique();
            entity.HasOne(e => e.Owner)
                .WithMany()
                .HasForeignKey(e => e.OwnerId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<ClubMember>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => new { e.ClubId, e.UserId }).IsUnique();
            entity.HasOne(e => e.Club)
                .WithMany(c => c.Members)
                .HasForeignKey(e => e.ClubId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<ClubMessage>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Text).HasMaxLength(2000);
            entity.HasIndex(e => new { e.ClubId, e.CreatedAt });
            entity.HasOne(e => e.Club)
                .WithMany(c => c.Messages)
                .HasForeignKey(e => e.ClubId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Restrict);
        });
    builder.Entity<CollegeTeacher>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.FullName).IsUnique();
            entity.Property(e => e.FullName).HasMaxLength(200);
            entity.Property(e => e.Position).HasMaxLength(500);
            entity.Property(e => e.PageUrl).HasMaxLength(1000);
            entity.Property(e => e.Phone).HasMaxLength(100);
            entity.Property(e => e.Email).HasMaxLength(200);
            entity.Property(e => e.PhotoUrl).HasMaxLength(1000);
        });

        builder.Entity<CollegeFreeAudienceSnapshot>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.Date).IsUnique();
            entity.Property(e => e.FreeAudiencesJson).HasColumnType("text");
            entity.Property(e => e.OccupiedAudiencesJson).HasColumnType("text");
        });

        builder.Entity<Building>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => e.Name).IsUnique();
            entity.Property(e => e.Name).HasMaxLength(200);
            entity.Property(e => e.Description).HasMaxLength(2000);
        });

        builder.Entity<Discipline>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Name).HasMaxLength(200);
            entity.HasIndex(e => e.Name).IsUnique();
        });

        builder.Entity<RefreshToken>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.TokenHash).HasMaxLength(64);
            entity.HasIndex(e => e.TokenHash).IsUnique();
            entity.HasIndex(e => e.UserId);
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<UserPermission>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => new { e.UserId, e.Permission }).IsUnique();
            entity.Property(e => e.Permission).HasConversion<int>();
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<UserAuthProvider>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Provider).HasConversion<int>();
            entity.Property(e => e.ProviderUserId).HasMaxLength(200);
            entity.Property(e => e.ProviderEmail).HasMaxLength(320);
            entity.HasIndex(e => new { e.Provider, e.ProviderUserId }).IsUnique();
            entity.HasIndex(e => new { e.UserId, e.Provider }).IsUnique();
            entity.HasOne(e => e.User)
                .WithMany(u => u.AuthProviders)
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<EmailLoginCode>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Email).HasMaxLength(320);
            entity.Property(e => e.CodeHash).HasMaxLength(64);
            entity.Property(e => e.RegistrationTokenHash).HasMaxLength(64);
            entity.Property(e => e.OAuthProvider).HasConversion<int?>();
            entity.Property(e => e.OAuthProviderUserId).HasMaxLength(200);
            entity.Property(e => e.OAuthDisplayName).HasMaxLength(200);
            entity.HasIndex(e => new { e.Email, e.CreatedAt });
            entity.HasIndex(e => e.RegistrationTokenHash);
        });

        builder.Entity<GameScore>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => new { e.GameId, e.Mode, e.UserId }).IsUnique();
            entity.Property(e => e.GameId).HasMaxLength(50);
            entity.Property(e => e.Mode).HasMaxLength(50);
            entity.HasIndex(e => new { e.GameId, e.Mode, e.Score });
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Auditorium>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => new { e.BuildingId, e.Number }).IsUnique();
            entity.Property(e => e.Number).HasMaxLength(50);
            entity.Property(e => e.DisplayName).HasMaxLength(200);
            entity.Property(e => e.LocationHint).HasMaxLength(500);
            entity.HasOne(e => e.Building)
                .WithMany(b => b.Auditoriums)
                .HasForeignKey(e => e.BuildingId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasMany(e => e.Disciplines)
                .WithMany(d => d.Auditoriums)
                .UsingEntity(join => join.ToTable("AuditoriumDisciplines"));
            entity.HasMany(e => e.Teachers)
                .WithMany()
                .UsingEntity(join => join.ToTable("AuditoriumTeachers"));
        });
        builder.Entity<PushSubscription>(entity =>
        {
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Endpoint).HasMaxLength(2048);
            entity.Property(x => x.P256DH).HasMaxLength(512);
            entity.Property(x => x.Auth).HasMaxLength(128);
            entity.Property(x => x.UserAgent).HasMaxLength(300);
            entity.HasIndex(x => x.Endpoint).IsUnique();
            entity.HasIndex(x => x.UserId);
            entity.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Notification>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Type).HasConversion<int>();
            entity.Property(e => e.Title).HasMaxLength(200);
            entity.Property(e => e.Body).HasMaxLength(1000);
            entity.Property(e => e.Url).HasMaxLength(500);
            entity.HasIndex(e => new { e.UserId, e.IsRead, e.CreatedAt });
            entity.HasIndex(e => new { e.PushSentAt, e.CreatedAt });
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<NotificationPreference>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Type).HasConversion<int>();
            // Only one row per (user, type) — an upsert target for preferences.
            entity.HasIndex(e => new { e.UserId, e.Type }).IsUnique();
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // NotifiedAtUtc powers the delayed-news publication worker.
        builder.Entity<Announcement>(entity =>
        {
            entity.HasIndex(e => new { e.IsPublished, e.PublishedAt });
            entity.HasIndex(e => new { e.NotifiedAtUtc, e.PublishedAt });
        });

        builder.Entity<Chat>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Kind).HasConversion<int>();
            // A normalized ordered pair: the same two users always share one
            // Direct row. Saved/Support are self-paired, so Kind is part of the key.
            entity.HasIndex(e => new { e.User1Id, e.User2Id, e.Kind }).IsUnique();
            entity.HasOne(e => e.User1)
                .WithMany()
                .HasForeignKey(e => e.User1Id)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(e => e.User2)
                .WithMany()
                .HasForeignKey(e => e.User2Id)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<ChatMessage>(entity =>
        {
            // bigint identity — monotonic order/pagination key used by the client.
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Id).ValueGeneratedOnAdd();
            entity.Property(e => e.Text).HasMaxLength(4000);
            entity.Property(e => e.FileName).HasMaxLength(200);
            entity.Property(e => e.ContentType).HasMaxLength(120);
            entity.Property(e => e.StorageKey).HasMaxLength(300);
            entity.Property(e => e.Kind).HasConversion<int>();
            entity.HasIndex(e => new { e.ChatId, e.Id });
            entity.HasOne(e => e.Chat)
                .WithMany(c => c.Messages)
                .HasForeignKey(e => e.ChatId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Sender)
                .WithMany()
                .HasForeignKey(e => e.SenderId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<ChatUpload>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Kind).HasConversion<int>();
            entity.Property(e => e.FileName).HasMaxLength(200);
            entity.Property(e => e.ContentType).HasMaxLength(120);
            entity.Property(e => e.StorageKey).HasMaxLength(300);
            entity.HasIndex(e => e.CreatedAt);
            entity.HasOne(e => e.Chat)
                .WithMany()
                .HasForeignKey(e => e.ChatId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Uploader)
                .WithMany()
                .HasForeignKey(e => e.UploaderId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<KnowledgeFile>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.GroupKey).HasMaxLength(20);
            entity.Property(e => e.Category).HasConversion<int>();
            entity.Property(e => e.FileName).HasMaxLength(200);
            entity.Property(e => e.Description).HasMaxLength(500);
            entity.Property(e => e.ContentType).HasMaxLength(120);
            entity.Property(e => e.StorageKey).HasMaxLength(300);
            // Listing one tab sorted by date, and the per-user daily quota.
            entity.HasIndex(e => new { e.GroupKey, e.CreatedAt });
            entity.HasIndex(e => new { e.UploaderId, e.CreatedAt });
            entity.HasOne(e => e.Uploader)
                .WithMany()
                .HasForeignKey(e => e.UploaderId)
                .OnDelete(DeleteBehavior.Restrict);
            // Deleting a folder keeps its files: they fall back to the tab root.
            entity.HasOne(e => e.Folder)
                .WithMany(f => f.Files)
                .HasForeignKey(e => e.FolderId)
                .OnDelete(DeleteBehavior.SetNull);
            entity.HasIndex(e => e.FolderId);
        });

        builder.Entity<KnowledgeFolder>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.GroupKey).HasMaxLength(20);
            entity.Property(e => e.Name).HasMaxLength(80);
            entity.Property(e => e.Description).HasMaxLength(500);
            entity.HasIndex(e => new { e.GroupKey, e.Name }).IsUnique();
            entity.HasOne(e => e.Creator)
                .WithMany()
                .HasForeignKey(e => e.CreatorId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<UserAchievement>(entity =>
        {
            entity.HasKey(e => e.Id);
            // One unlock per achievement per user.
            entity.HasIndex(e => new { e.UserId, e.Code }).IsUnique();
            entity.Property(e => e.Code).HasMaxLength(64);
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Referral>(entity =>
        {
            entity.HasKey(e => e.Id);
            // A new account can be attributed to exactly one inviter.
            entity.HasIndex(e => e.InviteeUserId).IsUnique();
            entity.HasIndex(e => new { e.InviterUserId, e.CreatedAt });
            entity.HasOne(e => e.Inviter)
                .WithMany()
                .HasForeignKey(e => e.InviterUserId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Invitee)
                .WithMany()
                .HasForeignKey(e => e.InviteeUserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<UserPurchase>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.ItemCode).HasMaxLength(64);
            entity.HasIndex(e => new { e.UserId, e.ItemCode }).IsUnique();
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<CoinTransaction>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Reason).HasMaxLength(200);
            entity.HasIndex(e => new { e.UserId, e.CreatedAt });
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ─── 404: Word Not Found ───────────────────────────────

        builder.Entity<Word404Word>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Word).HasMaxLength(6);
            entity.HasIndex(e => e.Word).IsUnique();
            entity.HasIndex(e => e.Length);
        });

        builder.Entity<Word404Round>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => new { e.UserId, e.WordId }).IsUnique();
            entity.HasIndex(e => new { e.UserId, e.Length, e.IsSolved });
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(e => e.Word)
                .WithMany()
                .HasForeignKey(e => e.WordId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        builder.Entity<Word404Guess>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Guess).HasMaxLength(6);
            entity.Property(e => e.Marks).HasMaxLength(6);
            entity.HasIndex(e => new { e.RoundId, e.Number }).IsUnique();
            entity.HasOne(e => e.Round)
                .WithMany(r => r.Guesses)
                .HasForeignKey(e => e.RoundId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ─── 4 в ряд (Connect Four) ────────────────────────────

        builder.Entity<Connect4Game>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.Property(e => e.Mode).HasConversion<int>();
            entity.Property(e => e.Status).HasConversion<int>();
            entity.Property(e => e.Board).HasMaxLength(42);
            entity.Property(e => e.InviteCode).HasMaxLength(16);
            // Two simultaneous moves cannot both pass the optimistic check.
            entity.Property(e => e.Version).IsConcurrencyToken();
            // Open invite codes are unique; NULLs are allowed and not indexed
            // against each other by PostgreSQL.
            entity.HasIndex(e => e.InviteCode).IsUnique();
            // One rematch per finished match even if both players click at once.
            entity.HasIndex(e => e.RematchOfGameId).IsUnique();
            entity.HasIndex(e => new { e.Status, e.CreatedAt });
            entity.HasIndex(e => new { e.Player1Id, e.CreatedAt });
            entity.HasIndex(e => new { e.Player2Id, e.CreatedAt });
            entity.HasOne(e => e.Player1)
                .WithMany()
                .HasForeignKey(e => e.Player1Id)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(e => e.Player2)
                .WithMany()
                .HasForeignKey(e => e.Player2Id)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(e => e.InvitedUser)
                .WithMany()
                .HasForeignKey(e => e.InvitedUserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        builder.Entity<Connect4Move>(entity =>
        {
            entity.HasKey(e => e.Id);
            entity.HasIndex(e => new { e.GameId, e.Number }).IsUnique();
            entity.HasOne(e => e.Game)
                .WithMany(g => g.Moves)
                .HasForeignKey(e => e.GameId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Connect4QueueEntry>(entity =>
        {
            // One queue slot per user: joining again refreshes the same row.
            entity.HasKey(e => e.UserId);
            entity.Property(e => e.Version).IsConcurrencyToken();
            entity.HasIndex(e => new { e.MatchedGameId, e.CreatedAt });
            entity.HasOne(e => e.User)
                .WithMany()
                .HasForeignKey(e => e.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
