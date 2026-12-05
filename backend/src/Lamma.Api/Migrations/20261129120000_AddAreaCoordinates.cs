using Lamma.Api.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Lamma.Api.Migrations
{
    /// <inheritdoc />
    [DbContext(typeof(LammaDbContext))]
    [Migration("20261129120000_AddAreaCoordinates")]
    public partial class AddAreaCoordinates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(name: "Latitude", table: "DeliveryAreas", type: "float", nullable: true);
            migrationBuilder.AddColumn<double>(name: "Longitude", table: "DeliveryAreas", type: "float", nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "Latitude", table: "DeliveryAreas");
            migrationBuilder.DropColumn(name: "Longitude", table: "DeliveryAreas");
        }
    }
}
