using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CollegePortal.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class MarketPreviewAndTerms : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<byte[]>(
                name: "Thumbnail",
                table: "MarketPhotos",
                type: "bytea",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Format",
                table: "MarketListings",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "Terms",
                table: "MarketListings",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Thumbnail",
                table: "MarketPhotos");

            migrationBuilder.DropColumn(
                name: "Format",
                table: "MarketListings");

            migrationBuilder.DropColumn(
                name: "Terms",
                table: "MarketListings");
        }
    }
}
