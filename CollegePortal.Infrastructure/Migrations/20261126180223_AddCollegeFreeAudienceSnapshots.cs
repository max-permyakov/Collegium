using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CollegePortal.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddCollegeFreeAudienceSnapshots : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CollegeFreeAudienceSnapshots",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Date = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    FreeAudiencesJson = table.Column<string>(type: "text", nullable: false),
                    OccupiedAudiencesJson = table.Column<string>(type: "text", nullable: false),
                    GroupsChecked = table.Column<int>(type: "integer", nullable: false),
                    GroupsWithSchedule = table.Column<int>(type: "integer", nullable: false),
                    GroupsFailed = table.Column<int>(type: "integer", nullable: false),
                    LessonsCount = table.Column<int>(type: "integer", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CollegeFreeAudienceSnapshots", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CollegeFreeAudienceSnapshots_Date",
                table: "CollegeFreeAudienceSnapshots",
                column: "Date",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CollegeFreeAudienceSnapshots");
        }
    }
}
